using System;
internal static class CallCreationPresentationTests {
 static int Main(){try{
 var owner=new object();var review=new NativeCallReview(owner,"company",7,"Sam");var operation=review.OperationId;
 if(!review.CanStart(owner,"company")||review.CanStart(new object(),"company")||review.CanStart(owner,"other"))throw new Exception("Call review must bind recipient to session and company.");
 review.Attempted=true;if(review.OperationId!=operation||review.Recipient!=7)throw new Exception("Uncertain retry must preserve operation and recipient.");
 review.Saved=true;if(review.CanStart(owner,"company"))throw new Exception("Saved calls cannot be retried.");
 string uri;if(!CallPhoneHandoff.TryTelephone("+1 (405) 555-0123",out uri)||uri!="tel:+14055550123")throw new Exception("Plain phone normalizes to tel URI.");
 foreach(var bad in new[]{"tel:123","123?body=x","123;999","123\r\n456","javascript:123","12","++14055550123"})if(CallPhoneHandoff.TryTelephone(bad,out uri))throw new Exception("Unsafe telephone accepted: "+bad);
 var launched="";CallPhoneHandoff.LaunchTelephone("4055550123",value=>launched=value);if(launched!="tel:4055550123")throw new Exception("Explicit dialer seam must receive only validated tel URI.");
 Console.WriteLine("Call creation: 13 synthetic checks passed; no requests, calls or OS launches.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}}
}
