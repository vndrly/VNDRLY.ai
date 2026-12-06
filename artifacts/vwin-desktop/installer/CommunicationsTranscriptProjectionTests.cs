using System;
using System.Collections.Generic;
using System.Linq;
internal static class CommunicationsTranscriptProjectionTests {
 static int Main(){try{
 var rows=new[]{new Dictionary<string,object>{{"speakerUserId",7},{"speakerName","Me"},{"text","later"},{"startsAtMs",2000}},new Dictionary<string,object>{{"speakerUserId",8},{"displayName","Other"},{"text","first"},{"startsAtMs",1000}}};
 var projected=AvailableTranscriptProjection.Project(rows).ToArray();
 if((string)projected[0]["body"]!="first"||(int)projected[1]["authorUserId"]!=7||(string)projected[0]["authorName"]!="Other")throw new Exception("Transcript projection must order segments and retain real speaker identity.");
 if(AvailableTranscriptProjection.Project(Enumerable.Repeat(rows[0],5001)).Count()!=5000)throw new Exception("Viewer must cap disclosed limit at5000.");
 if(AvailableTranscriptProjection.Project(new[]{new Dictionary<string,object>{{"text",""}}}).Any())throw new Exception("Empty segments cannot become fabricated speech.");
 Console.WriteLine("Available transcript projection:3 checks passed; no calls, capture or network.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}}
}
