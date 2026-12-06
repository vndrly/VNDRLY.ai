// Based on Microsoft's RNW 0.85 Fabric cpp-app template (MIT).
#include "pch.h"
#include "VWinAdmin.h"
#include "AutolinkedNativeModules.g.h"
#include "VWinAdminHost.h"
#include <shellapi.h>
#include <stdexcept>
#include <exception>
#include <memory>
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
struct AdminDllSession {
 std::wstring pipe;HWND parent=nullptr;DWORD ownerPid=0;std::atomic<HWND> hwnd{nullptr};std::atomic<int> status{0};std::atomic<bool> stop{false};
 std::mutex dispatcherMutex;winrt::Microsoft::UI::Dispatching::DispatcherQueue dispatcher{nullptr};
 HANDLE unsafe=CreateEventW(nullptr,TRUE,FALSE,nullptr);
 HANDLE ready=CreateEventW(nullptr,TRUE,FALSE,nullptr),done=CreateEventW(nullptr,TRUE,FALSE,nullptr);std::thread worker;
 ~AdminDllSession(){if(unsafe)CloseHandle(unsafe);if(ready)CloseHandle(ready);if(done)CloseHandle(done);}
};
struct AdminIslandState {
 winrt::Microsoft::ReactNative::ReactNativeHost host{nullptr};
 winrt::Microsoft::ReactNative::ReactNativeIsland island{nullptr};
 winrt::Microsoft::UI::Content::DesktopChildSiteBridge bridge{nullptr};
 bool closing=false,closeCallbackFinished=false,unloadSucceeded=false,instanceStarted=false;HWND ownedWindow=nullptr;AdminDllSession *session=nullptr;
 winrt::Windows::Foundation::IAsyncAction unloading{nullptr};
 ~AdminIslandState(){if(ownedWindow&&IsWindow(ownedWindow)){SetWindowLongPtrW(ownedWindow,GWLP_USERDATA,0);DestroyWindow(ownedWindow);}}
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
 if(!state->host||!state->instanceStarted){state->unloadSucceeded=true;state->closeCallbackFinished=true;if(state->ownedWindow==hwnd&&IsWindow(hwnd))DestroyWindow(hwnd);PostQuitMessage(0);return;}
 auto dispatcher=state->host.InstanceSettings().UIDispatcher();state->unloading=state->host.UnloadInstance();
 state->unloading.Completed([hwnd,state,dispatcher](auto const &,winrt::Windows::Foundation::AsyncStatus result){dispatcher.Post([hwnd,state,result]{state->unloadSucceeded=result==winrt::Windows::Foundation::AsyncStatus::Completed;if(state->ownedWindow==hwnd&&IsWindow(hwnd))DestroyWindow(hwnd);state->closeCallbackFinished=true;PostQuitMessage(0);});});
}
void PumpNativeMessage(){
 MSG message{};if(PeekMessageW(&message,nullptr,0,0,PM_REMOVE)){if(message.message!=WM_QUIT){TranslateMessage(&message);DispatchMessageW(&message);}}
 else MsgWaitForMultipleObjectsEx(0,nullptr,50,QS_ALLINPUT,MWMO_INPUTAVAILABLE);
}
[[noreturn]] void RetainUnsafeSession(AdminDllSession *session){
 StartupDiagnostic("Native shutdown was not confirmed; component retained until V/Win restarts.");session->status=-2;SetEvent(session->ready);SetEvent(session->unsafe);AdminPipe::Instance().Disconnect();for(;;)PumpNativeMessage();
}
LRESULT CALLBACK AdminIslandWindowProc(HWND hwnd,UINT message,WPARAM wparam,LPARAM lparam) noexcept {
 auto state=reinterpret_cast<AdminIslandState *>(GetWindowLongPtrW(hwnd,GWLP_USERDATA));
 try {
  if(message==WM_NCCREATE){auto create=reinterpret_cast<CREATESTRUCTW *>(lparam);SetWindowLongPtrW(hwnd,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(create->lpCreateParams));return TRUE;}
  if(message==WM_SIZE||message==WM_DPICHANGED||message==WM_DPICHANGED_AFTERPARENT){ResizeIsland(hwnd,state);return 0;}
  if(message==WM_NCDESTROY){if(state){state->ownedWindow=nullptr;if(state->session)state->session->hwnd=nullptr;}SetWindowLongPtrW(hwnd,GWLP_USERDATA,0);return DefWindowProcW(hwnd,message,wparam,lparam);}
  if(message==WM_GETDLGCODE)return DLGC_WANTALLKEYS;
  if(message==WM_SETFOCUS&&state&&state->island){state->island.NavigateFocus(winrt::Microsoft::ReactNative::FocusNavigationRequest(winrt::Microsoft::ReactNative::FocusNavigationReason::Restore));return 0;}
  if(message==WM_CLOSE||message==WM_DESTROY){CloseIsland(hwnd,state);return 0;}
 }catch(...){ExceptionDiagnostic();if(message!=WM_CLOSE)PostMessageW(hwnd,WM_CLOSE,0,0);}
 return DefWindowProcW(hwnd,message,wparam,lparam);
}
void RunAdminDll(AdminDllSession *session) noexcept {
 bool apartment=false;HANDLE activation=INVALID_HANDLE_VALUE;ULONG_PTR cookie=0;HMODULE instance=nullptr;
 AdminIslandState state;state.session=session;
 winrt::Microsoft::UI::Dispatching::DispatcherQueueController queue{nullptr};winrt::Microsoft::UI::Composition::Compositor compositor{nullptr};

 try{
  Stage("activate-native-component-context");
  if(!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS|GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,reinterpret_cast<LPCWSTR>(&RunAdminDll),&instance))throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));
  WCHAR modulePath[MAX_PATH];GetModuleFileNameW(instance,modulePath,MAX_PATH);WCHAR moduleDirectory[MAX_PATH];wcscpy_s(moduleDirectory,modulePath);PathCchRemoveFileSpec(moduleDirectory,MAX_PATH);
  ACTCTXW context{};context.cbSize=sizeof(context);context.dwFlags=ACTCTX_FLAG_RESOURCE_NAME_VALID|ACTCTX_FLAG_ASSEMBLY_DIRECTORY_VALID|ACTCTX_FLAG_HMODULE_VALID;context.lpSource=modulePath;context.lpResourceName=MAKEINTRESOURCEW(2);context.lpAssemblyDirectory=moduleDirectory;context.hModule=instance;
  activation=CreateActCtxW(&context);if(activation==INVALID_HANDLE_VALUE)throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));if(!ActivateActCtx(activation,&cookie))throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));
  Stage("initialize-native-sta");winrt::init_apartment(winrt::apartment_type::single_threaded);apartment=true;
  Stage("validate-same-process-host");auto parent=session->parent;DWORD parentPid=0;GetWindowThreadProcessId(parent,&parentPid);
  if(!parent||!IsWindow(parent)||parentPid!=GetCurrentProcessId()||session->ownerPid!=parentPid)throw std::runtime_error("The native Admin parent must belong to this desktop process.");
  Stage("connect-private-pipe");AdminPipe::Instance().Connect(session->pipe,session->ownerPid);
  Stage("create-dispatcher-compositor");
  queue=winrt::Microsoft::UI::Dispatching::DispatcherQueueController::CreateOnCurrentThread();{std::lock_guard lock(session->dispatcherMutex);session->dispatcher=queue.DispatcherQueue();}
  Stage("create-compositor");compositor=winrt::Microsoft::UI::Composition::Compositor();
  state.host=winrt::Microsoft::ReactNative::ReactNativeHost();
  auto settings=state.host.InstanceSettings();settings.UIDispatcher(winrt::Microsoft::ReactNative::ReactDispatcherHelper::UIThreadDispatcher());
  winrt::Microsoft::ReactNative::Composition::CompositionUIService::SetCompositor(settings,compositor);
  settings.RedBoxHandler(winrt::make<AdminErrorHandler>());
  settings.NativeLogger([](winrt::Microsoft::ReactNative::LogLevel level,winrt::hstring const &){if(level>=winrt::Microsoft::ReactNative::LogLevel::Error)StartupDiagnostic(level==winrt::Microsoft::ReactNative::LogLevel::Fatal?"rnw-log-fatal":"rnw-log-error");});
  settings.InstanceCreated([](auto const &,auto const &){StartupDiagnostic("rnw-instance-created");});
  settings.InstanceLoaded([](auto const &,auto const &args){StartupDiagnostic(args.Failed()?"rnw-instance-load-failed":"rnw-instance-load-succeeded");});
  settings.InstanceDestroyed([](auto const &,auto const &){StartupDiagnostic("rnw-instance-destroyed");});
  Stage("configure-rnw-host");RegisterAutolinkedNativeModulePackages(settings.PackageProviders());settings.PackageProviders().Append(winrt::make<AdminPackageProvider>());
  WCHAR directory[MAX_PATH];GetModuleFileNameW(instance,directory,MAX_PATH);PathCchRemoveFileSpec(directory,MAX_PATH);
  settings.BundleRootPath(std::wstring(L"file://").append(directory).append(L"\\Bundle\\"));settings.JavaScriptBundleFile(L"index.windows");settings.UseFastRefresh(false);settings.UseDeveloperSupport(false);settings.UseDirectDebugger(false);
  Stage("create-owned-child-hwnd");WNDCLASSW cls{};cls.hInstance=instance;cls.lpfnWndProc=AdminIslandWindowProc;cls.lpszClassName=L"VWinAdminFabricChild";cls.hCursor=LoadCursorW(nullptr,IDC_ARROW);RegisterClassW(&cls);
  RECT bounds{};GetClientRect(parent,&bounds);
  auto hwnd=CreateWindowExW(WS_EX_CONTROLPARENT,cls.lpszClassName,L"VNDRLY React Native Admin",WS_CHILD|WS_VISIBLE|WS_CLIPCHILDREN|WS_CLIPSIBLINGS,0,0,bounds.right,bounds.bottom,parent,nullptr,instance,&state);
  if(!hwnd)throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));state.ownedWindow=hwnd;
  Stage("create-content-island");state.island=winrt::Microsoft::ReactNative::ReactNativeIsland(compositor);
  Stage("connect-desktop-child-site");state.bridge=winrt::Microsoft::UI::Content::DesktopChildSiteBridge::Create(compositor,winrt::Microsoft::UI::GetWindowIdFromWindow(hwnd));
  state.bridge.ResizePolicy(winrt::Microsoft::UI::Content::ContentSizePolicy::ResizeContentToParentWindow);Stage("connect-island-to-child-site");state.bridge.Connect(state.island.Island());Stage("arrange-content-island");ResizeIsland(hwnd,&state);
  winrt::Microsoft::ReactNative::ReactCoreInjection::SetTopLevelWindowId(settings.Properties(),reinterpret_cast<uint64_t>(hwnd));
  Stage("reload-rnw-instance");state.instanceStarted=true;auto loading=state.host.ReloadInstance();Stage("attach-react-view-host");auto options=winrt::Microsoft::ReactNative::ReactViewOptions();options.ComponentName(L"VWinAdmin");state.island.ReactViewHost(winrt::Microsoft::ReactNative::ReactCoreInjection::MakeViewHost(state.host,options));
  Stage("show-content-island");state.bridge.Show();ShowWindow(hwnd,SW_SHOWNA);
  SetTimer(hwnd,71,200,[](HWND child,UINT,UINT_PTR,DWORD){auto host=GetParent(child);if(!IsWindow(host)){PostMessageW(child,WM_CLOSE,0,0);return;}RECT rect{};GetClientRect(host,&rect);MoveWindow(child,0,0,rect.right,rect.bottom,TRUE);});
  Stage("run-content-island-dispatcher");if(state.ownedWindow!=hwnd||!IsWindow(hwnd))throw winrt::hresult_error(HRESULT_FROM_WIN32(ERROR_INVALID_WINDOW_HANDLE));session->hwnd=hwnd;session->status=1;SetEvent(session->ready);if(session->stop)PostMessageW(hwnd,WM_CLOSE,0,0);queue.DispatcherQueue().RunEventLoop();
  session->status=3;
 }catch(...){ExceptionDiagnostic();session->status=-1;}
 // Every success and failure path must quiesce React and drain its callbacks before releasing DLL code.
 try {
  Stage("drain-react-shutdown");
  if(state.host&&state.instanceStarted){if(!state.closing)CloseIsland(state.ownedWindow,&state);while(!state.closeCallbackFinished)PumpNativeMessage();if(!state.unloadSucceeded)RetainUnsafeSession(session);}
  if(state.island)state.island.ReactViewHost(nullptr);if(state.bridge)state.bridge.Close();state.bridge=nullptr;state.island=nullptr;state.unloading=nullptr;state.host=nullptr;
  if(state.ownedWindow){auto owned=state.ownedWindow;SetWindowLongPtrW(owned,GWLP_USERDATA,0);state.ownedWindow=nullptr;DestroyWindow(owned);}
  if(queue)queue.ShutdownQueue();if(compositor)compositor.Close();{std::lock_guard lock(session->dispatcherMutex);session->dispatcher=nullptr;}queue=nullptr;compositor=nullptr;
  Stage("normal-shutdown");
 }catch(...){ExceptionDiagnostic();RetainUnsafeSession(session);}
 UnregisterClassW(L"VWinAdminFabricChild",instance);AdminPipe::Instance().Disconnect();if(apartment)winrt::uninit_apartment();if(cookie)DeactivateActCtx(0,cookie);if(activation!=INVALID_HANDLE_VALUE)ReleaseActCtx(activation);session->hwnd=nullptr;SetEvent(session->ready);SetEvent(session->done);
}

extern "C" __declspec(dllexport) void * __cdecl VWinAdminCreate(HWND parent,wchar_t const *pipe,DWORD ownerPid) noexcept {
 try {auto owned=std::make_unique<AdminDllSession>();auto session=owned.get();if(!session->ready||!session->done||!session->unsafe)throw winrt::hresult_error(HRESULT_FROM_WIN32(GetLastError()));session->parent=parent;session->pipe=pipe?pipe:L"";session->ownerPid=ownerPid;session->worker=std::thread([session]{RunAdminDll(session);});WaitForSingleObject(session->ready,20000);return owned.release();}catch(...){ExceptionDiagnostic();return nullptr;}
}
extern "C" __declspec(dllexport) int __cdecl VWinAdminStatus(void *value) noexcept {return value?static_cast<AdminDllSession *>(value)->status.load():-1;}
extern "C" __declspec(dllexport) void __cdecl VWinAdminClose(void *value) noexcept {
 if(!value)return;auto session=static_cast<AdminDllSession *>(value);session->stop=true;
 try{winrt::Microsoft::UI::Dispatching::DispatcherQueue dispatcher{nullptr};{std::lock_guard lock(session->dispatcherMutex);if(session->status==1)dispatcher=session->dispatcher;}if(dispatcher)dispatcher.TryEnqueue([session]{auto hwnd=session->hwnd.load();auto state=hwnd?reinterpret_cast<AdminIslandState *>(GetWindowLongPtrW(hwnd,GWLP_USERDATA)):nullptr;if(state&&state->session==session&&state->ownedWindow==hwnd)CloseIsland(hwnd,state);});}catch(...){ExceptionDiagnostic();}
}
extern "C" __declspec(dllexport) BOOL __cdecl VWinAdminWaitAndRelease(void *value,DWORD milliseconds) noexcept {
 if(!value)return TRUE;auto session=static_cast<AdminDllSession *>(value);HANDLE events[]={session->done,session->unsafe};if(WaitForMultipleObjects(2,events,FALSE,milliseconds)!=WAIT_OBJECT_0)return FALSE;try{if(session->worker.joinable())session->worker.join();delete session;return TRUE;}catch(...){ExceptionDiagnostic();return FALSE;}
}

