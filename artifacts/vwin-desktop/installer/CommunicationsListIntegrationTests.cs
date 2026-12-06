using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
internal static class CommunicationsListIntegrationTests
{
 private static readonly BindingFlags F=BindingFlags.NonPublic|BindingFlags.Instance;private static Type type,itemType;private static object desk;private static int checks;
 private static object Get(string name){return type.GetField(name,F).GetValue(desk);}private static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
 private static void Call(string method,params object[] args){type.GetMethod(method,F).Invoke(desk,args);}
 private static void Check(bool value,string name){if(!value)throw new Exception(name);checks++;}
 private static object Item(string name,string date,bool incoming){var item=Activator.CreateInstance(itemType);itemType.GetProperty("Title").SetValue(item,name,null);itemType.GetProperty("Subheading").SetValue(item,"Synthetic call",null);itemType.GetProperty("Fields").SetValue(item,new Dictionary<string,object>{{"id",Guid.NewGuid().ToString()},{incoming?"callerName":"recipientName",name},{"createdAt",date},{"incoming",incoming}},null);return item;}
 private static string Title(object item){return (string)itemType.GetProperty("Title").GetValue(item,null);}
 [STAThread]public static void Main(string[] args){var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);var wt=assembly.GetType("GlassWidget");var root=Activator.CreateInstance(wt,F,null,new object[]{false},null);var side=Activator.CreateInstance(wt,F,null,new object[]{true},null);var window=(Window)wt.GetField("window",F).GetValue(root);var assistant=(Window)wt.GetField("window",F).GetValue(side);type=assembly.GetType("WorkHubDesk");itemType=type.GetNestedType("CommsItem",BindingFlags.NonPublic);desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("HideAssistant",F)),root});window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;((FrameworkElement)Get("communicationsPanel")).Visibility=Visibility.Visible;
  var rows=(IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(itemType));var old=Item("Bob old","2026-12-01T12:00:00Z",true);var recent=Item("Alice recent","2026-12-06T12:00:00Z",false);rows.Add(old);rows.Add(recent);Set("commsMode","calls");Call("SetCommsItems",rows,"calls");var list=(ListBox)Get("commsList");var search=(TextBox)Get("communicationsLoadedSearch");var sort=(Button)Get("communicationsLoadedSort");
  Check(list.Items.Count==2&&Title(list.Items[0])=="Alice recent","Actual capture renders newest loaded call first");Check(((FrameworkElement)Get("communicationsLoadedHeader")).Visibility==Visibility.Visible,"Loaded-item header shown for calls");Check(((TextBlock)Get("communicationsLoadedScope")).Text.Contains("loaded calls"),"Header truthfully scopes filter to loaded calls");
  search.Text="Bob";Check(list.Items.Count==1&&ReferenceEquals(list.Items[0],old),"Native search event filters loaded records");search.Clear();Check(list.Items.Count==2,"Clearing native search restores every original");sort.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));Check(ReferenceEquals(list.Items[0],old),"Native date arrow toggles to oldest");sort.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));Check(ReferenceEquals(list.Items[0],recent),"Repeated ordering toggle is lossless");
  search.Text="Alice";Set("commsMode","missed");Call("SetCommsItems",rows,"missed");Check(search.Text==""&&list.Items.Count==2,"Changing supported list resets prior query");Set("commsMode","voicemail");Call("SetCommsItems",rows,"voicemail");Check(((TextBlock)Get("communicationsLoadedScope")).Text.Contains("loaded voicemail"),"Voicemail scoped header uses real supported mode");
  Set("commsMode","channels");Call("SetCommsItems",rows,"channels");Check(((FrameworkElement)Get("communicationsLoadedHeader")).Visibility==Visibility.Collapsed&&list.Items.Count==2,"Unrelated list retains existing items and hides loaded controls");
  Check((bool)itemType.GetProperty("IsOutgoingCall").GetValue(recent,null)&&!(bool)itemType.GetProperty("IsOutgoingCall").GetValue(old,null),"Root template getters preserve outgoing/incoming identity");
  wt.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();app.Shutdown();Console.WriteLine("Native loaded communications: "+checks+" WPF capture/filter/order checks passed; no sessions, network or shared data writes.");
 }
}
