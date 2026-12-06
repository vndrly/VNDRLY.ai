#include "pch.h"
#include "VWinAdminHost.h"
#include <vector>
#include <stdexcept>
using namespace winrt;
using namespace Windows::Data::Json;
namespace {
bool PipeTransfer(HANDLE pipe,HANDLE stopping,bool writing,void *buffer,DWORD length,DWORD &count){
  if(!stopping||WaitForSingleObject(stopping,0)==WAIT_OBJECT_0)return false;
  winrt::handle event{CreateEventW(nullptr,TRUE,FALSE,nullptr)};
  if(!event)return false;
  OVERLAPPED operation{};operation.hEvent=event.get();
  auto completed=writing?WriteFile(pipe,buffer,length,&count,&operation):ReadFile(pipe,buffer,length,&count,&operation);
  if(completed)return true;
  if(GetLastError()!=ERROR_IO_PENDING)return false;
  // Independent event/OVERLAPPED per direction permits a blocked reader and writer.
  HANDLE events[]={event.get(),stopping};
  auto wait=WaitForMultipleObjects(2,events,FALSE,INFINITE);
  if(wait!=WAIT_OBJECT_0){CancelIoEx(pipe,&operation);GetOverlappedResult(pipe,&operation,&count,TRUE);return false;}
  return GetOverlappedResult(pipe,&operation,&count,TRUE)!=FALSE;
}
}
AdminPipe &AdminPipe::Instance(){static AdminPipe instance;return instance;}
void AdminPipe::Connect(std::wstring const &name,DWORD hostPid){
  Disconnect();
  if(!stopping_||!ResetEvent(stopping_.get()))throw std::runtime_error("The desktop bridge could not initialize");
  if(name.rfind(L"VWinAdmin-",0)!=0||name.find_first_not_of(L"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-")!=std::wstring::npos)throw std::runtime_error("Invalid host pipe");
  auto full=L"\\\\.\\pipe\\"+name;
  for(int i=0;i<150;i++){
    pipe_=CreateFileW(full.c_str(),GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_EXISTING,FILE_FLAG_OVERLAPPED|SECURITY_SQOS_PRESENT|SECURITY_IDENTIFICATION,nullptr);
    if(pipe_!=INVALID_HANDLE_VALUE)break;
    Sleep(100);
  }
  ULONG serverPid=0;
  if(pipe_==INVALID_HANDLE_VALUE||!GetNamedPipeServerProcessId(pipe_,&serverPid)||serverPid!=hostPid)throw std::runtime_error("The desktop host could not be verified");
  reader_=std::thread([this]{ReadLoop();});
}
void AdminPipe::SetContext(Microsoft::ReactNative::ReactContext const &context){std::lock_guard lock(mutex_);context_=context;}
void AdminPipe::Request(std::string const &method,std::vector<std::string> const &args,std::function<void(bool,std::string const &)> complete){
  AdminBridgeDiagnostic("bridge-request-entered");
  auto id=std::to_string(++next_);
  try{JsonObject message;message.SetNamedValue(L"id",JsonValue::CreateStringValue(to_hstring(id)));message.SetNamedValue(L"method",JsonValue::CreateStringValue(to_hstring(method)));
    JsonArray values;for(auto const &value:args)values.Append(JsonValue::CreateStringValue(to_hstring(value)));message.SetNamedValue(L"args",values);
    auto encoded=to_string(message.Stringify())+"\n";
    {std::lock_guard lock(mutex_);pending_[id]=complete;}
    std::lock_guard writeLock(writeMutex_);DWORD written=0;
    if(pipe_==INVALID_HANDLE_VALUE||!PipeTransfer(pipe_,stopping_.get(),true,encoded.data(),static_cast<DWORD>(encoded.size()),written)||written!=encoded.size())throw std::runtime_error("The desktop bridge disconnected");
    AdminBridgeDiagnostic("bridge-request-written");
  }catch(...){
    AdminBridgeDiagnostic("bridge-request-failed");
    {std::lock_guard lock(mutex_);pending_.erase(id);}
    complete(false,"The desktop bridge disconnected. Reopen Admin.");
  }
}
void AdminPipe::ReadLoop(){
  bool apartment=false;
  try{
    winrt::init_apartment(winrt::apartment_type::multi_threaded);apartment=true;
    AdminBridgeDiagnostic("bridge-reader-started");
    std::string line;char chunk[8192];DWORD count;
    while(PipeTransfer(pipe_,stopping_.get(),false,chunk,sizeof(chunk),count)&&count){
      for(DWORD i=0;i<count;i++){
        if(chunk[i]!='\n'){line+=chunk[i];if(line.size()>24*1024*1024)throw std::runtime_error("Oversize bridge response");continue;}
        AdminBridgeDiagnostic("bridge-reply-received");auto message=JsonObject::Parse(to_hstring(line));line.clear();
        auto type=message.GetNamedString(L"type",L"reply");
        if(type==L"event"){
          Microsoft::ReactNative::ReactContext context{nullptr};{std::lock_guard lock(mutex_);context=context_;}
          if(context){auto name=message.GetNamedString(L"name");auto payload=to_string(message.GetNamedString(L"payload"));context.EmitJSEvent(L"RCTDeviceEventEmitter",name.c_str(),payload);}
        }else{
          auto id=to_string(message.GetNamedString(L"id"));std::function<void(bool,std::string const &)> complete;
          {std::lock_guard lock(mutex_);auto found=pending_.find(id);if(found!=pending_.end()){complete=found->second;pending_.erase(found);}}
          if(complete){AdminBridgeDiagnostic("bridge-promise-completing");complete(message.GetNamedBoolean(L"ok",false),to_string(message.GetNamedString(L"value",L"")));}
        }
      }
    }
  }catch(...){AdminBridgeDiagnostic("bridge-reader-failed");}
  std::map<std::string,std::function<void(bool,std::string const &)>> callbacks;{std::lock_guard lock(mutex_);callbacks.swap(pending_);}
  for(auto const &entry:callbacks)entry.second(false,"The desktop bridge disconnected. Reopen Admin.");
  if(apartment)winrt::uninit_apartment();
}
void AdminPipe::Disconnect() noexcept {
 try {
  {std::lock_guard lock(mutex_);context_=winrt::Microsoft::ReactNative::ReactContext{nullptr};}
  if(stopping_)SetEvent(stopping_.get());
  auto closing=pipe_.exchange(INVALID_HANDLE_VALUE);
  if(closing!=INVALID_HANDLE_VALUE)CancelIoEx(closing,nullptr);
  {std::lock_guard lock(writeMutex_);}
  if(reader_.joinable())reader_.join();
  if(closing!=INVALID_HANDLE_VALUE)CloseHandle(closing);
  std::map<std::string,std::function<void(bool,std::string const &)>> callbacks;{std::lock_guard lock(mutex_);callbacks.swap(pending_);}
  for(auto const &entry:callbacks)entry.second(false,"The desktop Admin session closed.");
 }catch(...){}
}
AdminPipe::~AdminPipe(){Disconnect();}
