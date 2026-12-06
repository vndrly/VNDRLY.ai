using System;
using System.IO;
using System.Linq;
internal static class ConversationStoreTests {
 static int Main(string[] args){if(args.Length>0){Environment.SetEnvironmentVariable("VWIN_TEST_CONVERSATION_DIRECTORY",args[0]);if(ConversationStore.Load("actor-A/company-A").Length!=2)return 2;return 0;}var directory=Path.Combine(Path.GetTempPath(),"vwin-conversation-fixture-"+Guid.NewGuid().ToString("N"));Environment.SetEnvironmentVariable("VWIN_TEST_CONVERSATION_DIRECTORY",directory);
 var turns=new[]{"You\nSynthetic private text","V\nSynthetic answer"};
 ConversationStore.Save("actor-A/company-A",turns);if(!ConversationStore.Load("actor-A/company-A").SequenceEqual(turns))throw new Exception("Current chat restart roundtrip");
 if(ConversationStore.Load("actor-B/company-A").Length!=0)throw new Exception("Actor isolation");
 if(ConversationStore.Load("actor-A/company-B").Length!=0)throw new Exception("Company isolation");
 if(Directory.GetFiles(directory,"*",SearchOption.AllDirectories).Any(file=>System.Text.Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains("Synthetic private text")))throw new Exception("Plaintext leaked");
 var child=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(System.Reflection.Assembly.GetExecutingAssembly().Location,"\""+directory+"\""){UseShellExecute=false,CreateNoWindow=true});child.WaitForExit();if(child.ExitCode!=0)throw new Exception("Fresh process did not restore conversation");
 var id=ConversationStore.Archive("actor-A/company-A",turns);ConversationStore.Save("actor-A/company-A",new string[0]);
 if(ConversationStore.Load("actor-A/company-A").Length!=0||ConversationStore.Archives("actor-A/company-A").Length!=1||!ConversationStore.LoadArchive("actor-A/company-A",id).SequenceEqual(turns))throw new Exception("New chat must retain archive only");
 Console.WriteLine("Conversation store:6 checks passed with isolated encrypted fixtures");return 0;}
}
