// Based on Microsoft's RNW 0.85 Fabric cpp-app template (MIT).
#include "pch.h"
#include "VWinAdmin.h"
#include "AutolinkedNativeModules.g.h"
#include "VWinAdminHost.h"
#include <shellapi.h>
#include <stdexcept>
#include <exception>
#include <cstdio>
#include <filesystem>
#include <sddl.h>
#include <vector>
namespace {
const char *startupStage="entry";
void StartupDiagnostic(char const *detail) noexcept {
 try {
  WCHAR local[32768];auto length=GetEnvironmentVariableW(L"LOCALAPPDATA",local,32768);if(!length||length>=32768)return;
  auto base=std::filesystem::path(local)/L"VNDRLY"/L"VWIN";std::filesystem::create_directories(base);auto folder=base/L"AdminDiagnostics";
  HANDLE token=nullptr;if(!OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&token))return;
  DWORD size=0;GetTokenInformation(token,TokenUser,nullptr,0,&size);std::vector<unsigned char> info(size);
  if(!GetTokenInformation(token,TokenUser,info.data(),size,&size)){CloseHandle(token);return;}CloseHandle(token);
  LPWSTR sid=nullptr;if(!ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER *>(info.data())->User.Sid,&sid))return;
  auto acl=std::wstring(L"D:P(A;;FA;;;SY)(A;;FA;;;")+sid+L")";LocalFree(sid);PSECURITY_DESCRIPTOR descriptor=nullptr;
  if(!ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(),SDDL_REVISION_1,&descriptor,nullptr))return;
  SECURITY_ATTRIBUTES attributes{sizeof(SECURITY_ATTRIBUTES),descriptor,FALSE};CreateDirectoryW(folder.c_str(),&attributes);
  if(!SetFileSecurityW(folder.c_str(),DACL_SECURITY_INFORMATION|PROTECTED_DACL_SECURITY_INFORMATION,descriptor)){LocalFree(descriptor);return;}
  auto file=folder/(std::to_wstring(GetCurrentProcessId())+L".log");auto output=CreateFileW(file.c_str(),FILE_APPEND_DATA|FILE_READ_ATTRIBUTES,FILE_SHARE_READ|FILE_SHARE_WRITE,&attributes,OPEN_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr);LocalFree(descriptor);
  if(output==INVALID_HANDLE_VALUE)return;
  LARGE_INTEGER bytes{};if(GetFileSizeEx(output,&bytes)&&bytes.QuadPart<65536){std::string message=std::string(startupStage)+": "+detail+"\r\n";if(message.size()>2048)message.resize(2048);DWORD written=0;WriteFile(output,message.data(),static_cast<DWORD>(message.size()),&written,nullptr);FlushFileBuffers(output);}CloseHandle(output);
 }catch(...){}
}
void Stage(char const *stage) noexcept {startupStage=stage;StartupDiagnostic("starting");}
void ExceptionDiagnostic() noexcept {
 try {auto error=std::current_exception();if(error)std::rethrow_exception(error);StartupDiagnostic("terminated without active C++ exception");}
 catch(winrt::hresult_error const &error){char code[64];sprintf_s(code,"HRESULT 0x%08X",static_cast<unsigned int>(error.code().value));StartupDiagnostic(code);StartupDiagnostic(winrt::to_string(error.message()).c_str());}
 catch(std::exception const &error){StartupDiagnostic(error.what());}
 catch(...){StartupDiagnostic("unknown native exception");}
}
}
struct AdminPackageProvider : winrt::implements<AdminPackageProvider,winrt::Microsoft::ReactNative::IReactPackageProvider>{
 void CreatePackage(winrt::Microsoft::ReactNative::IReactPackageBuilder const &builder) noexcept {AddAttributedModules(builder,true);}
};
_Use_decl_annotations_ int CALLBACK WinMain(HINSTANCE,HINSTANCE,PSTR,int){
 std::set_terminate([]{ExceptionDiagnostic();ExitProcess(2);});
 try{
  Stage("initialize-winrt");
  winrt::init_apartment(winrt::apartment_type::single_threaded);
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  Stage("validate-owned-host");
  int argc=0;auto argv=CommandLineToArgvW(GetCommandLineW(),&argc);
  std::wstring pipe;HWND parent=nullptr;DWORD hostPid=0;
  for(int i=1;i+1<argc;i+=2){std::wstring key=argv[i];if(key==L"--pipe")pipe=argv[i+1];else if(key==L"--parent")parent=reinterpret_cast<HWND>(_wcstoui64(argv[i+1],nullptr,10));else if(key==L"--host-pid")hostPid=wcstoul(argv[i+1],nullptr,10);else throw std::runtime_error("Unknown host argument");}
  LocalFree(argv);DWORD parentPid=0;GetWindowThreadProcessId(parent,&parentPid);
  if(!parent||!IsWindow(parent)||!hostPid||hostPid!=parentPid)throw std::runtime_error("An authenticated desktop host is required");
  Stage("connect-private-pipe");
  AdminPipe::Instance().Connect(pipe,hostPid);
  WCHAR directory[MAX_PATH];GetModuleFileNameW(nullptr,directory,MAX_PATH);PathCchRemoveFileSpec(directory,MAX_PATH);
  Stage("create-rnw-app");
  auto app=winrt::Microsoft::ReactNative::ReactNativeAppBuilder().Build();
  Stage("configure-rnw-host");
  auto settings=app.ReactNativeHost().InstanceSettings();
  RegisterAutolinkedNativeModulePackages(settings.PackageProviders());settings.PackageProviders().Append(winrt::make<AdminPackageProvider>());
  settings.BundleRootPath(std::wstring(L"file://").append(directory).append(L"\\Bundle\\"));
  settings.JavaScriptBundleFile(L"index.windows");settings.UseFastRefresh(false);settings.UseDeveloperSupport(false);settings.UseDirectDebugger(false);
  app.ReactViewOptions().ComponentName(L"VWinAdmin");
  Stage("create-appwindow");
  auto window=app.AppWindow();window.Title(L"VNDRLY Admin");
  auto hwnd=winrt::Microsoft::UI::GetWindowFromWindowId(window.Id());
  // Both processes are PerMonitorV2. Only this owned RNW HWND is embedded.
  Stage("attach-owned-child-hwnd");
  auto style=GetWindowLongPtrW(hwnd,GWL_STYLE);
  SetWindowLongPtrW(hwnd,GWL_STYLE,(style&~(WS_CAPTION|WS_THICKFRAME|WS_POPUP|WS_SYSMENU|WS_MINIMIZEBOX|WS_MAXIMIZEBOX))|WS_CHILD|WS_CLIPCHILDREN|WS_CLIPSIBLINGS);
  SetLastError(0);if(!SetParent(hwnd,parent)&&GetLastError()!=0)throw std::runtime_error("RNW child window could not attach");
  RECT bounds{};GetClientRect(parent,&bounds);SetWindowPos(hwnd,nullptr,0,0,bounds.right,bounds.bottom,SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
  SetTimer(hwnd,71,200,[](HWND child,UINT,UINT_PTR,DWORD){auto host=GetParent(child);if(!IsWindow(host)){PostMessageW(child,WM_CLOSE,0,0);return;}RECT rect{};GetClientRect(host,&rect);MoveWindow(child,0,0,rect.right,rect.bottom,TRUE);});
  Stage("start-rnw-dispatcher");
  app.Start();Stage("normal-shutdown");return 0;
 }catch(...){ExceptionDiagnostic();return 1;}
}
