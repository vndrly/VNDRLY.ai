using System;
using System.Text.RegularExpressions;
internal sealed class NativeCallReview {
 internal readonly object Session;internal readonly string Scope,Name;internal readonly int Recipient;
 internal readonly Guid OperationId=Guid.NewGuid();internal bool Attempted,Saved;
 internal NativeCallReview(object session,string scope,int recipient,string name){Session=session;Scope=scope;Recipient=recipient;Name=name;}
 internal bool CanStart(object session,string scope){return !Saved&&Recipient>0&&ReferenceEquals(Session,session)&&Scope==scope;}
}
internal static class CallPhoneHandoff {
 internal const string SetupUri="ms-settings:mobile-devices-addphone-direct";
 internal static bool TryTelephone(string number,out string uri){
  uri=null;if(string.IsNullOrWhiteSpace(number)||number.Length>40||!Regex.IsMatch(number,@"^\+?[0-9 ()-]+$"))return false;
  var normalized=Regex.Replace(number,@"[ ()-]","");
  if(!Regex.IsMatch(normalized,@"^\+?[0-9]{3,15}$"))return false;
  uri="tel:"+normalized;return true;
 }
 internal static void LaunchTelephone(string number,Action<string> launch){string uri;if(!TryTelephone(number,out uri))throw new InvalidOperationException("Enter a plain phone number with 3 to 15 digits.");launch(uri);}
}
