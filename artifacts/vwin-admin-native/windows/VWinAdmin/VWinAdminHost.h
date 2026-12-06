#pragma once
#include <NativeModules.h>
#include <winrt/Windows.Data.Json.h>
#include <functional>
#include <map>
#include <mutex>
#include <thread>
#include <atomic>
#include <vector>
#include <optional>

// Fixed stage names only: no RPC arguments, response bodies or session data.
void AdminBridgeDiagnostic(char const *stage) noexcept;

// The pipe contains RPC arguments/results only. Authentication remains in WPF.
class AdminPipe final {
 public:
  static AdminPipe &Instance();
  void Connect(std::wstring const &name, DWORD hostPid);
  void Disconnect() noexcept;
  void SetContext(winrt::Microsoft::ReactNative::ReactContext const &context);
  void Request(std::string const &method, std::vector<std::string> const &args,
      std::function<void(bool, std::string const &)> complete);
  ~AdminPipe();
 private:
  void ReadLoop();
  std::atomic<HANDLE> pipe_{INVALID_HANDLE_VALUE};
  winrt::handle stopping_{CreateEventW(nullptr,TRUE,TRUE,nullptr)};
  std::thread reader_;
  std::mutex mutex_, writeMutex_;
  std::map<std::string, std::function<void(bool, std::string const &)>> pending_;
  std::atomic<unsigned long long> next_{0};
  winrt::Microsoft::ReactNative::ReactContext context_{nullptr};
};

REACT_MODULE(VWinAdminHost)
struct VWinAdminHost {
  REACT_INIT(Initialize)
  void Initialize(winrt::Microsoft::ReactNative::ReactContext const &context) noexcept { AdminBridgeDiagnostic("bridge-module-initialize");AdminPipe::Instance().SetContext(context); }
  REACT_METHOD(getBootstrap)
  void getBootstrap(winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { AdminBridgeDiagnostic("bridge-bootstrap-called");StringRequest("getBootstrap", {}, promise); }
  REACT_METHOD(request)
  void request(std::string method, std::string path, std::string body, std::string context, std::string headers,
      winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("request", {method,path,body,context,headers}, promise); }
  REACT_METHOD(pickFile)
  void pickFile(std::string kind, std::string options, winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("pickFile", {kind,options}, promise); }
  REACT_METHOD(releaseSelection)
  void releaseSelection(std::string selection,winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept {VoidRequest("releaseSelection",{selection},promise);}
  REACT_METHOD(readFile)
  void readFile(std::string selection,winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept {StringRequest("readFile",{selection},promise);}
  REACT_METHOD(playCamera)
  void playCamera(std::string channel,std::string title,std::string context,winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept {BoolRequest("playCamera",{channel,title,context},promise);}
  REACT_METHOD(printDocument)
  void printDocument(std::string title,std::string document,winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept {BoolRequest("printDocument",{title,document},promise);}
  REACT_METHOD(upload)
  void upload(std::string path, std::string fields, std::string selection, std::string context,
      winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("upload", {path,fields,selection,context}, promise); }
  REACT_METHOD(cropImage)
  void cropImage(std::string selection, std::string rect, winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("cropImage", {selection,rect}, promise); }
  REACT_METHOD(getCurrentLocation)
  void getCurrentLocation(winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("getCurrentLocation", {}, promise); }
  REACT_METHOD(createOperationId)
  void createOperationId(winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept { StringRequest("createOperationId", {}, promise); }
  REACT_METHOD(getSecureValue)
  void getSecureValue(std::string key, winrt::Microsoft::ReactNative::ReactPromise<std::optional<std::string>> promise) noexcept {
    AdminPipe::Instance().Request("getSecureValue",{key},[promise](bool ok,std::string const &value){if(!ok)promise.Reject(value.c_str());else if(value=="null")promise.Resolve(std::nullopt);else promise.Resolve(value);});
  }
  REACT_METHOD(setSecureValue)
  void setSecureValue(std::string key,std::string value,winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept {VoidRequest("setSecureValue",{key,value},promise);}
  REACT_METHOD(removeSecureValue)
  void removeSecureValue(std::string key,winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept {VoidRequest("removeSecureValue",{key},promise);}
  REACT_METHOD(saveFile)
  void saveFile(std::string name, std::string base64, std::string mime, winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept { BoolRequest("saveFile", {name,base64,mime}, promise); }
  REACT_METHOD(download)
  void download(std::string path, std::string name, std::string context, winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept { BoolRequest("download", {path,name,context}, promise); }
  REACT_METHOD(downloadRequest)
  void downloadRequest(std::string method,std::string path,std::string body,std::string name,std::string context,std::string headers,winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept {BoolRequest("downloadRequest",{method,path,body,name,context,headers},promise);}
  REACT_METHOD(resolveImage)
  void resolveImage(std::string path,std::string context,winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept {StringRequest("resolveImage",{path,context},promise);}
  REACT_METHOD(openExternal)
  void openExternal(std::string url, winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept { VoidRequest("openExternal", {url}, promise); }
  REACT_METHOD(navigate)
  void navigate(std::string route,winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept {VoidRequest("navigate",{route},promise);}
  REACT_METHOD(close)
  void close(winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept { VoidRequest("close", {}, promise); }
  REACT_METHOD(addListener)
  void addListener(std::string) noexcept {}
  REACT_METHOD(removeListeners)
  void removeListeners(double) noexcept {}
 private:
  static void StringRequest(std::string const &method, std::vector<std::string> const &args, winrt::Microsoft::ReactNative::ReactPromise<std::string> promise) noexcept {
    AdminPipe::Instance().Request(method,args,[promise](bool ok,std::string const &value){if(ok)promise.Resolve(value);else promise.Reject(value.c_str());});
  }
  static void BoolRequest(std::string const &method, std::vector<std::string> const &args, winrt::Microsoft::ReactNative::ReactPromise<bool> promise) noexcept {
    AdminPipe::Instance().Request(method,args,[promise](bool ok,std::string const &value){if(ok)promise.Resolve(value=="true");else promise.Reject(value.c_str());});
  }
  static void VoidRequest(std::string const &method, std::vector<std::string> const &args, winrt::Microsoft::ReactNative::ReactPromise<void> promise) noexcept {
    AdminPipe::Instance().Request(method,args,[promise](bool ok,std::string const &value){if(ok)promise.Resolve();else promise.Reject(value.c_str());});
  }
};
