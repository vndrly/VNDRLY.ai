#include "pch.h"
#include "VWinAdminHost.h"
#include <vector>
#include <stdexcept>
using namespace winrt;
using namespace Windows::Data::Json;
AdminPipe &AdminPipe::Instance(){static AdminPipe instance;return instance;}
void AdminPipe::Connect(std::wstring const &name,DWORD hostPid){
  if(name.rfind(L"VWinAdmin-",0)!=0||name.find_first_not_of(L"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-")!=std::wstring::npos)throw std::runtime_error("Invalid host pipe");
  auto full=L"\\\\.\\pipe\\"+name;
  for(int i=0;i<150;i++){
    pipe_=CreateFileW(full.c_str(),GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_EXISTING,SECURITY_SQOS_PRESENT|SECURITY_IDENTIFICATION,nullptr);
    if(pipe_!=INVALID_HANDLE_VALUE)break;
    Sleep(100);
  }
  ULONG serverPid=0;
  if(pipe_==INVALID_HANDLE_VALUE||!GetNamedPipeServerProcessId(pipe_,&serverPid)||serverPid!=hostPid)throw std::runtime_error("The desktop host could not be verified");
  reader_=std::thread([this]{ReadLoop();});
}
void AdminPipe::SetContext(Microsoft::ReactNative::ReactContext const &context){std::lock_guard lock(mutex_);context_=context;}
void AdminPipe::Request(std::string const &method,std::vector<std::string> const &args,std::function<void(bool,std::string const &)> complete){
  auto id=std::to_string(++next_);
  try{JsonObject message;message.SetNamedValue(L"id",JsonValue::CreateStringValue(to_hstring(id)));message.SetNamedValue(L"method",JsonValue::CreateStringValue(to_hstring(method)));
    JsonArray values;for(auto const &value:args)values.Append(JsonValue::CreateStringValue(to_hstring(value)));message.SetNamedValue(L"args",values);
    auto encoded=to_string(message.Stringify())+"\n";
    {std::lock_guard lock(mutex_);pending_[id]=complete;}
    std::lock_guard writeLock(writeMutex_);DWORD written=0;
    if(pipe_==INVALID_HANDLE_VALUE||!WriteFile(pipe_,encoded.data(),static_cast<DWORD>(encoded.size()),&written,nullptr)||written!=encoded.size())throw std::runtime_error("The desktop bridge disconnected");
  }catch(...){
    {std::lock_guard lock(mutex_);pending_.erase(id);}
    complete(false,"The desktop bridge disconnected. Reopen Admin.");
  }
}
void AdminPipe::ReadLoop(){
  try{
    winrt::init_apartment(winrt::apartment_type::multi_threaded);
    std::string line;char chunk[8192];DWORD count;
    while(ReadFile(pipe_,chunk,sizeof(chunk),&count,nullptr)&&count){
      for(DWORD i=0;i<count;i++){
        if(chunk[i]!='\n'){line+=chunk[i];if(line.size()>24*1024*1024)throw std::runtime_error("Oversize bridge response");continue;}
        auto message=JsonObject::Parse(to_hstring(line));line.clear();
        auto type=message.GetNamedString(L"type",L"reply");
        if(type==L"event"){
          Microsoft::ReactNative::ReactContext context{nullptr};{std::lock_guard lock(mutex_);context=context_;}
          if(context){auto name=message.GetNamedString(L"name");auto payload=to_string(message.GetNamedString(L"payload"));context.EmitJSEvent(L"RCTDeviceEventEmitter",name.c_str(),payload);}
        }else{
          auto id=to_string(message.GetNamedString(L"id"));std::function<void(bool,std::string const &)> complete;
          {std::lock_guard lock(mutex_);auto found=pending_.find(id);if(found!=pending_.end()){complete=found->second;pending_.erase(found);}}
          if(complete)complete(message.GetNamedBoolean(L"ok",false),to_string(message.GetNamedString(L"value",L"")));
        }
      }
    }
  }catch(...){}
  std::map<std::string,std::function<void(bool,std::string const &)>> callbacks;{std::lock_guard lock(mutex_);callbacks.swap(pending_);}
  for(auto const &entry:callbacks)entry.second(false,"The desktop bridge disconnected. Reopen Admin.");
}
AdminPipe::~AdminPipe(){if(reader_.joinable())CancelSynchronousIo(reader_.native_handle());if(pipe_!=INVALID_HANDLE_VALUE)CloseHandle(pipe_);if(reader_.joinable())reader_.join();}
