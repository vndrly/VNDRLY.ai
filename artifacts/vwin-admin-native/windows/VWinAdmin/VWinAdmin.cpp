// Based on Microsoft's RNW 0.85 Fabric cpp-app template (MIT).
#include "pch.h"
#include "VWinAdmin.h"
#include "AutolinkedNativeModules.g.h"
#include "VWinAdminHost.h"
#include <shellapi.h>
#include <stdexcept>
struct AdminPackageProvider : winrt::implements<AdminPackageProvider,winrt::Microsoft::ReactNative::IReactPackageProvider>{
 void CreatePackage(winrt::Microsoft::ReactNative::IReactPackageBuilder const &builder) noexcept {AddAttributedModules(builder,true);}
};
_Use_decl_annotations_ int CALLBACK WinMain(HINSTANCE,HINSTANCE,PSTR,int){
 try{
  winrt::init_apartment(winrt::apartment_type::single_threaded);
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  int argc=0;auto argv=CommandLineToArgvW(GetCommandLineW(),&argc);
  std::wstring pipe;HWND parent=nullptr;DWORD hostPid=0;
  for(int i=1;i+1<argc;i+=2){std::wstring key=argv[i];if(key==L"--pipe")pipe=argv[i+1];else if(key==L"--parent")parent=reinterpret_cast<HWND>(_wcstoui64(argv[i+1],nullptr,10));else if(key==L"--host-pid")hostPid=wcstoul(argv[i+1],nullptr,10);else throw std::runtime_error("Unknown host argument");}
  LocalFree(argv);DWORD parentPid=0;GetWindowThreadProcessId(parent,&parentPid);
  if(!parent||!IsWindow(parent)||!hostPid||hostPid!=parentPid)throw std::runtime_error("An authenticated desktop host is required");
  AdminPipe::Instance().Connect(pipe,hostPid);
  WCHAR directory[MAX_PATH];GetModuleFileNameW(nullptr,directory,MAX_PATH);PathCchRemoveFileSpec(directory,MAX_PATH);
  auto app=winrt::Microsoft::ReactNative::ReactNativeAppBuilder().Build();
  auto settings=app.ReactNativeHost().InstanceSettings();
  RegisterAutolinkedNativeModulePackages(settings.PackageProviders());settings.PackageProviders().Append(winrt::make<AdminPackageProvider>());
  settings.BundleRootPath(std::wstring(L"file://").append(directory).append(L"\\Bundle\\"));
  settings.JavaScriptBundleFile(L"index.windows");settings.UseFastRefresh(false);settings.UseDeveloperSupport(false);settings.UseDirectDebugger(false);
  app.ReactViewOptions().ComponentName(L"VWinAdmin");
  auto window=app.AppWindow();window.Title(L"VNDRLY Admin");
  auto hwnd=winrt::Microsoft::UI::GetWindowFromWindowId(window.Id());
  // Both processes are PerMonitorV2. Only this owned RNW HWND is embedded.
  auto style=GetWindowLongPtrW(hwnd,GWL_STYLE);
  SetWindowLongPtrW(hwnd,GWL_STYLE,(style&~(WS_CAPTION|WS_THICKFRAME|WS_POPUP|WS_SYSMENU|WS_MINIMIZEBOX|WS_MAXIMIZEBOX))|WS_CHILD|WS_CLIPCHILDREN|WS_CLIPSIBLINGS);
  SetLastError(0);if(!SetParent(hwnd,parent)&&GetLastError()!=0)throw std::runtime_error("RNW child window could not attach");
  RECT bounds{};GetClientRect(parent,&bounds);SetWindowPos(hwnd,nullptr,0,0,bounds.right,bounds.bottom,SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
  SetTimer(hwnd,71,200,[](HWND child,UINT,UINT_PTR,DWORD){auto host=GetParent(child);if(!IsWindow(host)){PostMessageW(child,WM_CLOSE,0,0);return;}RECT rect{};GetClientRect(host,&rect);MoveWindow(child,0,0,rect.right,rect.bottom,TRUE);});
  app.Start();return 0;
 }catch(...){return 1;}
}
