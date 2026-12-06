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
std::atomic<char const *> startupStage{"entry"};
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
  LARGE_INTEGER bytes{};if(GetFileSizeEx(output,&bytes)&&bytes.QuadPart<65536){std::string message=std::string(startupStage.load())+": "+detail+"\r\n";if(message.size()>2048)message.resize(2048);DWORD written=0;WriteFile(output,message.data(),static_cast<DWORD>(message.size()),&written,nullptr);FlushFileBuffers(output);}CloseHandle(output);
 }catch(...){}
}
void Stage(char const *stage) noexcept {startupStage.store(stage);StartupDiagnostic("starting");}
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
struct AdminErrorHandler : winrt::implements<AdminErrorHandler,winrt::Microsoft::ReactNative::IRedBoxHandler> {
 bool IsDevSupportEnabled() noexcept {return true;}
 void ShowNewError(winrt::Microsoft::ReactNative::IRedBoxErrorInfo const &info,winrt::Microsoft::ReactNative::RedBoxErrorType type) noexcept {Report(info);StartupDiagnostic(type==winrt::Microsoft::ReactNative::RedBoxErrorType::Native?"native-instance-error":"javascript-instance-error");}
 void UpdateError(winrt::Microsoft::ReactNative::IRedBoxErrorInfo const &info) noexcept {Report(info);}
 void DismissRedBox() noexcept {}
 static void Report(winrt::Microsoft::ReactNative::IRedBoxErrorInfo const &info) noexcept {
  try {
   auto name=winrt::to_string(info.Name());
   if(name!="TypeError"&&name!="ReferenceError"&&name!="SyntaxError"&&name!="RangeError"&&name!="Error"&&name!="Invariant Violation")name="unclassified-error";
   StartupDiagnostic(name.c_str());unsigned count=0;
   for(auto const &frame:info.Callstack()){if(++count>3)break;auto file=std::filesystem::path(frame.File().c_str()).filename().string();if(file.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-")!=std::string::npos)file="bundle";auto location=file+":"+std::to_string(frame.Line())+":"+std::to_string(frame.Column());StartupDiagnostic(location.c_str());}
   // Error bodies, messages, component props, arguments and extra data are deliberately excluded.
  }catch(...){}
 }
};
struct AdminIslandState {
 winrt::Microsoft::ReactNative::ReactNativeHost host{nullptr};
 winrt::Microsoft::ReactNative::ReactNativeIsland island{nullptr};
 winrt::Microsoft::UI::Content::DesktopChildSiteBridge bridge{nullptr};
 bool closing=false;
};
void ResizeIsland(HWND hwnd,AdminIslandState *state){
 if(!state||!state->bridge||!state->island)return;
 RECT rect{};GetClientRect(hwnd,&rect);auto scale=GetDpiForWindow(hwnd)/96.0f;if(scale<=0)scale=1;
 state->bridge.MoveAndResize({0,0,rect.right,rect.bottom});state->island.ScaleFactor(scale);
 winrt::Microsoft::ReactNative::LayoutConstraints constraints;
 constraints.LayoutDirection=winrt::Microsoft::ReactNative::LayoutDirection::Undefined;
 constraints.MinimumSize=constraints.MaximumSize={rect.right/scale,rect.bottom/scale};
 state->island.Arrange(constraints,{0,0});
}
void CloseIsland(HWND hwnd,AdminIslandState *state){
 if(!state||state->closing)return;state->closing=true;
 if(!state->host){if(IsWindow(hwnd))DestroyWindow(hwnd);PostQuitMessage(0);return;}
 auto dispatcher=state->host.InstanceSettings().UIDispatcher();auto unload=state->host.UnloadInstance();
 unload.Completed([hwnd,dispatcher](auto const &,winrt::Windows::Foundation::AsyncStatus){dispatcher.Post([hwnd]{if(IsWindow(hwnd))DestroyWindow(hwnd);PostQuitMessage(0);});});
}
LRESULT CALLBACK AdminIslandWindowProc(HWND hwnd,UINT message,WPARAM wparam,LPARAM lparam) noexcept {
 auto state=reinterpret_cast<AdminIslandState *>(GetWindowLongPtrW(hwnd,GWLP_USERDATA));
 try {
  if(message==WM_NCCREATE){auto create=reinterpret_cast<CREATESTRUCTW *>(lparam);SetWindowLongPtrW(hwnd,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(create->lpCreateParams));return TRUE;}
  if(message==WM_SIZE||message==WM_DPICHANGED||message==WM_DPICHANGED_AFTERPARENT){ResizeIsland(hwnd,state);return 0;}
  if(message==WM_GETDLGCODE)return DLGC_WANTALLKEYS;
  if(message==WM_SETFOCUS&&state&&state->island){state->island.NavigateFocus(winrt::Microsoft::ReactNative::FocusNavigationRequest(winrt::Microsoft::ReactNative::FocusNavigationReason::Restore));return 0;}
  if(message==WM_CLOSE||message==WM_DESTROY){CloseIsland(hwnd,state);return 0;}
 }catch(...){ExceptionDiagnostic();if(message!=WM_CLOSE)PostMessageW(hwnd,WM_CLOSE,0,0);}
 return DefWindowProcW(hwnd,message,wparam,lparam);
}
_Use_decl_annotations_ int CALLBACK WinMain(HINSTANCE instance,HINSTANCE,PSTR,int){
 std::set_terminate([]{ExceptionDiagnostic();ExitProcess(2);});
 try{
  Stage("initialize-winrt");winrt::init_apartment(winrt::apartment_type::single_threaded);
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  Stage("validate-owned-host");int argc=0;auto argv=CommandLineToArgvW(GetCommandLineW(),&argc);
  std::wstring pipe;HWND parent=nullptr;DWORD hostPid=0;
  for(int i=1;i+1<argc;i+=2){std::wstring key=argv[i];if(key==L"--pipe")pipe=argv[i+1];else if(key==L"--parent")parent=reinterpret_cast<HWND>(_wcstoui64(argv[i+1],nullptr,10));else if(key==L"--host-pid")hostPid=wcstoul(argv[i+1],nullptr,10);else throw std::runtime_error("Unknown host argument");}
  LocalFree(argv);DWORD parentPid=0;GetWindowThreadProcessId(parent,&parentPid);
  if(!parent||!IsWindow(parent)||!hostPid||hostPid!=parentPid)throw std::runtime_error("An authenticated desktop host is required");
  Stage("connect-private-pipe");AdminPipe::Instance().Connect(pipe,hostPid);
  Stage("create-dispatcher-compositor");
  auto queue=winrt::Microsoft::UI::Dispatching::DispatcherQueueController::CreateOnCurrentThread();
  Stage("create-compositor");auto compositor=winrt::Microsoft::UI::Composition::Compositor();
  AdminIslandState state;state.host=winrt::Microsoft::ReactNative::ReactNativeHost();
  auto settings=state.host.InstanceSettings();settings.UIDispatcher(winrt::Microsoft::ReactNative::ReactDispatcherHelper::UIThreadDispatcher());
  winrt::Microsoft::ReactNative::Composition::CompositionUIService::SetCompositor(settings,compositor);
  settings.RedBoxHandler(winrt::make<AdminErrorHandler>());
  settings.NativeLogger([](winrt::Microsoft::ReactNative::LogLevel level,winrt::hstring const &){if(level>=winrt::Microsoft::ReactNative::LogLevel::Error)StartupDiagnostic(level==winrt::Microsoft::ReactNative::LogLevel::Fatal?"rnw-log-fatal":"rnw-log-error");});
  settings.InstanceCreated([](auto const &,auto const &){StartupDiagnostic("rnw-instance-created");});
  settings.InstanceLoaded([](auto const &,auto const &args){StartupDiagnostic(args.Failed()?"rnw-instance-load-failed":"rnw-instance-load-succeeded");});
  settings.InstanceDestroyed([](auto const &,auto const &){StartupDiagnostic("rnw-instance-destroyed");});
  Stage("configure-rnw-host");RegisterAutolinkedNativeModulePackages(settings.PackageProviders());settings.PackageProviders().Append(winrt::make<AdminPackageProvider>());
  WCHAR directory[MAX_PATH];GetModuleFileNameW(nullptr,directory,MAX_PATH);PathCchRemoveFileSpec(directory,MAX_PATH);
  settings.BundleRootPath(std::wstring(L"file://").append(directory).append(L"\\Bundle\\"));settings.JavaScriptBundleFile(L"index.windows");settings.UseFastRefresh(false);settings.UseDeveloperSupport(false);settings.UseDirectDebugger(false);
  Stage("create-owned-child-hwnd");WNDCLASSW cls{};cls.hInstance=instance;cls.lpfnWndProc=AdminIslandWindowProc;cls.lpszClassName=L"VWinAdminFabricChild";cls.hCursor=LoadCursorW(nullptr,IDC_ARROW);RegisterClassW(&cls);
  RECT bounds{};GetClientRect(parent,&bounds);
  auto hwnd=CreateWindowExW(WS_EX_CONTROLPARENT,cls.lpszClassName,L"VNDRLY React Native Admin",WS_CHILD|WS_VISIBLE|WS_CLIPCHILDREN|WS_CLIPSIBLINGS,0,0,bounds.right,bounds.bottom,parent,nullptr,instance,&state);
  if(!hwnd)throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));
  Stage("create-content-island");state.island=winrt::Microsoft::ReactNative::ReactNativeIsland(compositor);
  Stage("connect-desktop-child-site");state.bridge=winrt::Microsoft::UI::Content::DesktopChildSiteBridge::Create(compositor,winrt::Microsoft::UI::GetWindowIdFromWindow(hwnd));
  state.bridge.ResizePolicy(winrt::Microsoft::UI::Content::ContentSizePolicy::ResizeContentToParentWindow);Stage("connect-island-to-child-site");state.bridge.Connect(state.island.Island());Stage("arrange-content-island");ResizeIsland(hwnd,&state);
  winrt::Microsoft::ReactNative::ReactCoreInjection::SetTopLevelWindowId(settings.Properties(),reinterpret_cast<uint64_t>(hwnd));
  Stage("reload-rnw-instance");auto loading=state.host.ReloadInstance();Stage("attach-react-view-host");auto options=winrt::Microsoft::ReactNative::ReactViewOptions();options.ComponentName(L"VWinAdmin");state.island.ReactViewHost(winrt::Microsoft::ReactNative::ReactCoreInjection::MakeViewHost(state.host,options));
  Stage("show-content-island");state.bridge.Show();ShowWindow(hwnd,SW_SHOWNA);
  SetTimer(hwnd,71,200,[](HWND child,UINT,UINT_PTR,DWORD){auto host=GetParent(child);if(!IsWindow(host)){PostMessageW(child,WM_CLOSE,0,0);return;}RECT rect{};GetClientRect(host,&rect);MoveWindow(child,0,0,rect.right,rect.bottom,TRUE);});
  Stage("run-content-island-dispatcher");queue.DispatcherQueue().RunEventLoop();
  Stage("unload-content-island");state.island.ReactViewHost(nullptr);state.bridge.Close();state.bridge=nullptr;state.island=nullptr;AdminPipe::Instance().SetContext(winrt::Microsoft::ReactNative::ReactContext{nullptr});state.host=nullptr;
  compositor.Close();queue.ShutdownQueue();Stage("normal-shutdown");return 0;
 }catch(...){ExceptionDiagnostic();return 1;}
}
