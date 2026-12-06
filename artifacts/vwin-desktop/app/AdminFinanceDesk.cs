using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Web.Script.Serialization;

internal sealed partial class WorkHubDesk
{
    private sealed class AdminFinanceAttempt
    {
        internal string Action, Operation;
        internal object Payload;
    }
    // An unresolved result retains the frozen payload and blocks changed financial commands.
    private readonly Dictionary<string,AdminFinanceAttempt> adminFinancePending=new Dictionary<string,AdminFinanceAttempt>();
    private StackPanel adminFinanceBody,adminFinanceRecovery;
    private string AdminFinanceScope(int vendor)
    {return WorkHubApi.Number(desktopSession,"userId")+":"+vendor;}
    private static Dictionary<string,object> AdminObject(Dictionary<string,object> data,string key)
    {return WorkHubApi.Get(data,key) as Dictionary<string,object> ?? new Dictionary<string,object>();}
    private static string AdminChoice(ComboBox choice){return Convert.ToString(choice.SelectedValue,CultureInfo.InvariantCulture);}
    private static long AdminCents(TextBox field,bool positive)
    {
        decimal value;
        if(!decimal.TryParse(field.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out value)||value<0||(positive&&value==0)||value>10000000000m)
            throw new InvalidOperationException("Enter a valid USD amount.");
        return checked((long)decimal.Round(value*100m,0,MidpointRounding.AwayFromZero));
    }
    private static string AdminDate(TextBox field)
    {
        DateTime value;
        if(!DateTime.TryParseExact(field.Text,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out value))throw new InvalidOperationException("Use YYYY-MM-DD for dates.");
        return value.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);
    }
    private async Task<Dictionary<string,object>> AdminOperation(string path,object body)
    {
        var session=desktopSession;
        if(!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed; reopen the page.");
        adminStatus.Text="Saving…";
        try
        {
            var result=await api.StaffingSave(path,body,HttpMethod.Post);
            if(!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed; reopen the page.");
            adminStatus.Text="Server response received.";return result;
        }
        catch {adminStatus.Text="The action was not verified. Refresh and inspect before retrying.";throw;}
    }
    private async Task AdminFinanceAction(int vendor,string action,object payload)
    {
        var key=AdminFinanceScope(vendor);
        if(adminFinancePending.ContainsKey(key))throw new InvalidOperationException("Resolve the retained finance action before creating another operation.");
        var json=new JavaScriptSerializer();
        var attempt=new AdminFinanceAttempt{Action=action,Operation=Guid.NewGuid().ToString(),Payload=json.DeserializeObject(json.Serialize(payload))};
        adminFinancePending[key]=attempt;
        await AdminRetryFinance(vendor,key,attempt);
    }
    private async Task AdminRetryFinance(int vendor,string key,AdminFinanceAttempt attempt)
    {
        if(key!=AdminFinanceScope(vendor))throw new InvalidOperationException("Return to the original company and account to resolve this finance action.");
        try
        {
            await AdminOperation("work-hub/finance/"+attempt.Action,CommsEnvelope(attempt.Operation,"vendor",vendor,attempt.Payload));
        }
        catch(WorkHubRequestException error)
        {
            // These responses explicitly reject authentication/validation before execution.
            if(error.Status==System.Net.HttpStatusCode.BadRequest||error.Status==System.Net.HttpStatusCode.Unauthorized||error.Status==System.Net.HttpStatusCode.Forbidden||error.Status==System.Net.HttpStatusCode.NotFound||(int)error.Status==422)
            {adminFinancePending.Remove(key);if(adminFinanceBody!=null)adminFinanceBody.IsEnabled=true;if(adminFinanceRecovery!=null){adminFinanceRecovery.Children.Clear();adminFinanceRecovery.Visibility=Visibility.Collapsed;}}
            else ShowAdminFinanceRecovery(vendor);
            throw;
        }
        catch {ShowAdminFinanceRecovery(vendor);throw;}
        adminFinancePending.Remove(key);
        await OpenNativeAdmin("/admin/billing-payroll");
    }
    private void ShowAdminFinanceRecovery(int vendor)
    {
        AdminFinanceAttempt attempt;
        if(adminFinanceRecovery==null||!adminFinancePending.TryGetValue(AdminFinanceScope(vendor),out attempt))return;
        adminFinanceRecovery.Children.Clear();adminFinanceRecovery.Visibility=Visibility.Visible;
        if(adminFinanceBody!=null)adminFinanceBody.IsEnabled=false;
        AdminNote(adminFinanceRecovery,"The previous finance result is unresolved. Draft fields and new financial actions are locked. Inspect the current server records below, then retry the retained action to resolve its original operation; retries keep the same values and operation ID.");
        AdminHeading(adminFinanceRecovery,AdminLabel(attempt.Action));
        var payload=attempt.Payload as Dictionary<string,object>;if(payload!=null)AdminData(adminFinanceRecovery,payload,0);
        var key=AdminFinanceScope(vendor);
        adminFinanceRecovery.Children.Add(StaffButton("Retry retained finance action",()=>AdminRetryFinance(vendor,key,attempt)));
    }
    private void AdminNote(Panel panel,string text)
    {panel.Children.Add(new TextBlock{Text=text,TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,5,0,8)});}
    private void RenderAdminFinance(Dictionary<string,object> data,int vendor)
    {
        adminFinanceRecovery=new StackPanel{Visibility=Visibility.Collapsed};adminContents.Children.Add(adminFinanceRecovery);
        adminFinanceBody=new StackPanel();adminContents.Children.Add(adminFinanceBody);
        var permissions=AdminObject(data,"permissions");var providers=AdminObject(data,"providers");
        AdminNote(adminFinanceBody,WorkHubApi.Text(providers,"message"));AdminData(AdminCard(adminFinanceBody,"Platform fee"),AdminObject(data,"fee"),0);
        var members=WorkHubApi.Rows(data,"members").ToArray();
        if(true.Equals(WorkHubApi.Get(permissions,"billing")))
        {
            var invoices=AdminCard(adminFinanceBody,"Invoices");
            RenderAdminInvoiceDraft(invoices,vendor,null);
            foreach(var row in WorkHubApi.Rows(data,"invoices"))
            {
                var invoice=AdminObject(row,"data");var id=WorkHubApi.Text(row,"id");var status=WorkHubApi.Text(invoice,"status");
                var card=AdminCard(invoices,WorkHubApi.Text(invoice,"customer")+" · "+status);AdminData(card,invoice,0);
                AdminExport(card,new Dictionary<string,object>{{"invoices",new[]{invoice}}},"Invoice "+id);
                card.Children.Add(StaffButton("Print invoice",()=>{var print=new PrintDialog();if(print.ShowDialog()==true)print.PrintVisual(card,"Invoice "+id);return Task.CompletedTask;}));
                if(status=="draft")
                {
                    RenderAdminInvoiceDraft(card,vendor,row);
                    card.Children.Add(StaffButton("Issue invoice",()=>AdminFinanceAction(vendor,"issue",new{id})));
                }
                else
                {
                    card.Children.Add(StaffButton("Create share link",()=>AdminFinanceAction(vendor,"share",new{id})));
                    if(WorkHubApi.Text(invoice,"shareToken").Length>0)
                    {
                        card.Children.Add(StaffButton("Copy invoice link",()=>{Clipboard.SetText("https://vndrly.ai/api/work-hub/finance/public/"+WorkHubApi.Text(invoice,"shareToken"));return Task.CompletedTask;}));
                        card.Children.Add(StaffButton("Revoke share link",()=>AdminFinanceAction(vendor,"revoke-share",new{id})));
                    }
                    if(true.Equals(WorkHubApi.Get(providers,"email")))
                    {var recipient=AdminField(card,"Email invoice to","",254);card.Children.Add(StaffButton("Send invoice email",()=>AdminFinanceAction(vendor,"email",new{id,to=recipient.Text.Trim()})));}
                    if(status=="issued")
                    {
                        var amount=AdminField(card,"Outside payment USD","",30);var method=AdminSelect(card,"Payment method",new[]{"bank","cash","check"},"bank");var reference=AdminField(card,"Payment reference","",100);
                        card.Children.Add(StaffButton("Record outside payment",()=>AdminFinanceAction(vendor,"payment",new{id,amountCents=AdminCents(amount,true),method=AdminChoice(method),reference=reference.Text.Trim()})));
                    }
                    if(true.Equals(WorkHubApi.Get(permissions,"refund")))
                    foreach(var payment in WorkHubApi.Rows(invoice,"payments"))
                    {
                        var refund=AdminField(card,"Refund USD · "+WorkHubApi.Text(payment,"reference"),"",30);var paymentId=WorkHubApi.Text(payment,"id");
                        card.Children.Add(StaffButton("Record outside refund",async()=>{var cents=AdminCents(refund,true);if(MessageBox.Show(window,"Record an outside refund of USD "+(cents/100m).ToString("0.00",CultureInfo.InvariantCulture)+"? No funds will move.","Review refund",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;await AdminFinanceAction(vendor,"refund",new{id,paymentId,amountCents=cents});}));
                    }
                }
            }
            AdminData(AdminCard(adminFinanceBody,"Ticket billing invoices"),new Dictionary<string,object>{{"invoices",WorkHubApi.Get(data,"canonicalInvoices")}},0);
        }
        if(true.Equals(WorkHubApi.Get(permissions,"payrollView")))
        {
            var payroll=AdminCard(adminFinanceBody,"Payroll");
            foreach(var row in WorkHubApi.Rows(data,"payroll"))
            {
                var card=AdminCard(payroll,"Payroll "+WorkHubApi.Text(row,"id"));var draft=AdminObject(row,"data");AdminData(card,draft,0);var payrollId=WorkHubApi.Text(row,"id");
                if(true.Equals(WorkHubApi.Get(permissions,"payrollApprove"))&&WorkHubApi.Text(draft,"status")=="draft")
                    card.Children.Add(StaffButton("Approve payroll draft",async()=>{if(MessageBox.Show(window,"Approve this reviewed payroll draft? Provider submission remains disconnected; no funds will move.","Review payroll approval",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;await AdminFinanceAction(vendor,"payroll-approve",new{id=payrollId});}));
            }
            if(true.Equals(WorkHubApi.Get(permissions,"payrollPrepare")))
            {
                var form=AdminCard(payroll,"Prepare payroll draft");var end=AdminField(form,"Period end (YYYY-MM-DD)",DateTime.Today.ToString("yyyy-MM-dd"),10);
                var person=AdminSelect(form,"Employee",members.Select(m=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(m,"userId")),WorkHubApi.Text(m,"displayName"))),"");
                var gross=AdminField(form,"Gross USD","",30);
                form.Children.Add(StaffButton("Save payroll draft",()=>{int user;if(!int.TryParse(AdminChoice(person),out user)||user<=0)throw new InvalidOperationException("Select an employee.");return AdminFinanceAction(vendor,"payroll-save",new{periodEnd=AdminDate(end),employees=new[]{new{userId=user,grossCents=AdminCents(gross,false)}}});}));
            }
            AdminNote(payroll,"Payroll approval records the reviewed draft. External submission, taxes and direct deposit remain disconnected; no funds move.");
        }
        if(true.Equals(WorkHubApi.Get(permissions,"administer")))
        {
            var form=AdminCard(adminFinanceBody,"Finance role assignments");var grants=WorkHubApi.Rows(data,"grants").ToArray();
            var member=AdminSelect(form,"Company member",members.Select(m=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(m,"userId")),WorkHubApi.Text(m,"displayName"))),"");
            var roles=new Dictionary<string,CheckBox>();foreach(var role in new[]{"billing_manager","payroll_viewer","payroll_preparer","payroll_approver"}){var box=new CheckBox{Content=AdminLabel(role),Margin=new Thickness(0,5,0,5)};roles[role]=box;form.Children.Add(box);}
            member.SelectionChanged+=(s,e)=>{var selectedMember=e.AddedItems.OfType<KeyValuePair<string,string>>().Select(item=>item.Key).FirstOrDefault()??AdminChoice(member);var grant=grants.Select(g=>AdminObject(g,"data")).FirstOrDefault(g=>Convert.ToString(WorkHubApi.Get(g,"userId"))==selectedMember);var selected=grant==null?new string[0]:(WorkHubApi.Get(grant,"roles") as System.Collections.IEnumerable ?? new object[0]).Cast<object>().Select(Convert.ToString).ToArray();foreach(var role in roles)role.Value.IsChecked=selected.Contains(role.Key);};
            form.Children.Add(StaffButton("Save finance roles",()=>{int user;if(!int.TryParse(AdminChoice(member),out user)||user<=0)throw new InvalidOperationException("Select a company member.");return AdminFinanceAction(vendor,"grant",new{userId=user,roles=roles.Where(r=>r.Value.IsChecked==true).Select(r=>r.Key).ToArray()});}));
        }
        ShowAdminFinanceRecovery(vendor);
    }
    private void RenderAdminInvoiceDraft(Panel parent,int vendor,Dictionary<string,object> row)
    {
        var data=row==null?new Dictionary<string,object>():AdminObject(row,"data");var form=AdminCard(parent,row==null?"New invoice draft":"Edit draft");
        var customer=AdminField(form,"Customer",WorkHubApi.Text(data,"customer"),200);var description=AdminField(form,"Description",WorkHubApi.Text(data,"description"));
        var total=AdminField(form,"Total USD",data.Count==0?"":(Convert.ToDecimal(WorkHubApi.Get(data,"amountCents"))/100m).ToString(CultureInfo.InvariantCulture),30);
        var due=AdminField(form,"Due date (YYYY-MM-DD)",WorkHubApi.Text(data,"dueDate"),10);
        form.Children.Add(StaffButton("Save invoice draft",()=>{var payload=new Dictionary<string,object>{{"customer",customer.Text.Trim()},{"description",description.Text.Trim()},{"amountCents",AdminCents(total,true)},{"dueDate",AdminDate(due)}};if(row!=null)payload["id"]=WorkHubApi.Get(row,"id");return AdminFinanceAction(vendor,"invoice-save",payload);}));
    }
    private async Task AdminDownloadFile(string endpoint,string filename,object body=null)
    {
        var session=desktopSession;if(!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
        var dialog=new Microsoft.Win32.SaveFileDialog{FileName=filename,Filter="Export files|*.*"};if(dialog.ShowDialog(window)!=true)return;
        var bytes=await api.AdminDownload(endpoint,body);if(!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed; export was discarded.");
        System.IO.File.WriteAllBytes(dialog.FileName,bytes);adminStatus.Text="Saved "+bytes.Length.ToString(CultureInfo.InvariantCulture)+" bytes.";
    }
    private void RenderAdminImportExport(Dictionary<string,object> data,int vendor)
    {
        var imports=AdminCard(adminContents,"One-time CSV import");AdminNote(imports,"Import channels, unassigned tasks or channel notes. Existing records are preserved. Review the server preview before confirming.");
        var source=AdminField(imports,"Source name","",120);var category=AdminSelect(imports,"Category",new[]{"tasks","channels","notes"},"tasks");
        var channel=AdminSelect(imports,"Destination channel (notes)",new string[0],"");
        imports.Children.Add(StaffButton("Load channels",async()=>{var result=await api.CommunicationsRead("channels");channel.ItemsSource=WorkHubApi.Rows(result,"items").Select(r=>new KeyValuePair<string,string>(WorkHubApi.Text(r,"id"),WorkHubApi.Text(r,"name"))).ToArray();}));
        var csv=AdminField(imports,"CSV content","",1024*1024);csv.AcceptsReturn=true;csv.Height=160;csv.VerticalScrollBarVisibility=ScrollBarVisibility.Auto;
        var mappings=new Dictionary<string,ComboBox>();foreach(var name in new[]{"External ID","Title","Body","Due at"})mappings[name]=AdminSelect(imports,name+" column",new string[0],"");
        List<string[]> parsed=null;var staged=new StackPanel();var previewOperation=Guid.NewGuid().ToString();string previewFingerprint=null;
        Action map=()=>{parsed=AdminParseCsv(csv.Text);if(parsed.Count<2||parsed.Count>501)throw new InvalidOperationException("Include a header and 1–500 data rows.");var options=new[]{new KeyValuePair<string,string>("","Not mapped")}.Concat(parsed[0].Select((name,index)=>new KeyValuePair<string,string>(index.ToString(CultureInfo.InvariantCulture),name))).ToArray();foreach(var pair in mappings){pair.Value.ItemsSource=options;var match=Array.FindIndex(parsed[0],x=>string.Equals(x,pair.Key,StringComparison.OrdinalIgnoreCase));pair.Value.SelectedValue=match<0?"":match.ToString(CultureInfo.InvariantCulture);}staged.Children.Clear();previewOperation=Guid.NewGuid().ToString();};
        imports.Children.Add(StaffButton("Choose CSV file",()=>{var picker=new Microsoft.Win32.OpenFileDialog{Filter="CSV (*.csv)|*.csv"};if(picker.ShowDialog(window)==true){csv.Text=System.IO.File.ReadAllText(picker.FileName);map();}return Task.CompletedTask;}));
        imports.Children.Add(StaffButton("Read CSV columns",()=>{map();return Task.CompletedTask;}));
        csv.TextChanged+=(s,e)=>{parsed=null;staged.Children.Clear();previewOperation=Guid.NewGuid().ToString();};
        imports.Children.Add(StaffButton("Preview import",async()=>
        {
            if(parsed==null)throw new InvalidOperationException("Read the CSV columns first.");
            Func<string[],string,string> cell=(row,name)=>{int index;return int.TryParse(AdminChoice(mappings[name]),out index)&&index>=0&&index<row.Length?row[index]:"";};
            var body=new Dictionary<string,object>{{"operationId",previewOperation},{"source",source.Text.Trim()},{"category",AdminChoice(category)},{"rows",parsed.Skip(1).Select(r=>new{externalId=cell(r,"External ID"),title=cell(r,"Title"),body=cell(r,"Body"),dueAt=AdminChoice(category)=="tasks"&&cell(r,"Due at").Length>0?cell(r,"Due at"):null}).ToArray()}};
            if(AdminChoice(category)=="notes")body["channelId"]=AdminChoice(channel);
            var fingerprint=new JavaScriptSerializer().Serialize(body.Where(pair=>pair.Key!="operationId").ToDictionary(pair=>pair.Key,pair=>pair.Value));if(previewFingerprint!=fingerprint){previewOperation=Guid.NewGuid().ToString();previewFingerprint=fingerprint;body["operationId"]=previewOperation;}
            var result=await AdminOperation("work-hub/transfers/preview",body);staged.Children.Clear();AdminData(staged,result,0);var batch=AdminObject(result,"batch");RenderAdminApplyImport(staged,batch);
        }));imports.Children.Add(staged);
        foreach(var batch in WorkHubApi.Rows(data,"batches")){var card=AdminCard(adminContents,"Saved import · "+WorkHubApi.Text(batch,"status"));AdminData(card,batch,0);AdminData(card,new Dictionary<string,object>{{"items",WorkHubApi.Rows(data,"items").Where(i=>WorkHubApi.Text(i,"batchId")==WorkHubApi.Text(batch,"id")).ToArray()}},0);RenderAdminApplyImport(card,batch);}
        var exports=AdminCard(adminContents,"Company exports");var dataset=AdminSelect(exports,"Dataset",new[]{"tasks","calendar","channels"},"tasks");var format=AdminSelect(exports,"Format",new[]{"csv","pdf","ics","zip"},"csv");var expiry=AdminField(exports,"Expires at (local YYYY-MM-DD HH:mm)",DateTime.Now.AddDays(1).ToString("yyyy-MM-dd HH:mm"),30);var jobPanel=new StackPanel();exports.Children.Add(jobPanel);var operation=Guid.NewGuid().ToString();string exportFingerprint=null;
        exports.Children.Add(StaffButton("Create export",async()=>
        {
            DateTime expires;if(!DateTime.TryParseExact(expiry.Text,"yyyy-MM-dd HH:mm",CultureInfo.InvariantCulture,DateTimeStyles.AssumeLocal,out expires)||expires<=DateTime.Now)throw new InvalidOperationException("Enter a future export expiry.");
            var selected=AdminChoice(dataset);var type=AdminChoice(format);if((type=="ics"&&selected!="calendar")||((type=="pdf"||type=="zip")&&selected=="calendar"))throw new InvalidOperationException("Calendar supports CSV or iCal. Other datasets support CSV, PDF or ZIP.");
            var fingerprint=selected+":"+type+":"+expires.ToUniversalTime().ToString("o");if(exportFingerprint!=fingerprint){operation=Guid.NewGuid().ToString();exportFingerprint=fingerprint;}
            var job=await AdminOperation("work-hub/exports",new{operationId=operation,owner=new{type="vendor",id=vendor},export=new{dataset=selected,format=type,scope=new{selectors=new{}}},expiresAt=expires.ToUniversalTime().ToString("o")});operation=Guid.NewGuid().ToString();jobPanel.Children.Clear();RenderAdminExportJob(jobPanel,job);
        }));
        var audited=AdminCard(adminContents,"Audited operational CSV");var auditDataset=AdminSelect(audited,"Dataset",new[]{"payroll","quickbooks-time","assets","staffing","safety"},"staffing");
        audited.Children.Add(StaffButton("Create audited CSV",()=>AdminDownloadFile("work-hub/exports/implementation-a","vndrly-"+AdminChoice(auditDataset)+".csv",new{dataset=AdminChoice(auditDataset),scope=new{ownerOrgType="vendor",ownerOrgId=vendor}})));
    }
    private void RenderAdminApplyImport(Panel parent,Dictionary<string,object> batch)
    {
        if(WorkHubApi.Text(batch,"status")!="preview")return;var operation=Guid.NewGuid().ToString();var id=WorkHubApi.Text(batch,"id");
        parent.Children.Add(StaffButton("Confirm saved preview and import",async()=>{await AdminOperation("work-hub/transfers/"+id+"/apply",new{operationId=operation,confirm=true});await OpenNativeAdmin("/admin/import-export");}));
    }
    private void RenderAdminExportJob(Panel parent,Dictionary<string,object> job)
    {
        AdminData(parent,job,0);var id=WorkHubApi.Text(job,"id");
        parent.Children.Add(StaffButton("Refresh export status",async()=>{var next=await api.StaffingRead("work-hub/exports/"+id);parent.Children.Clear();RenderAdminExportJob(parent,next);}));
        if(WorkHubApi.Text(job,"status")=="completed")parent.Children.Add(StaffButton("Download export",()=>AdminDownloadFile("work-hub/exports/"+id+"/download",WorkHubApi.Text(job,"fileName"))));
    }
    private static List<string[]> AdminParseCsv(string text)
    {
        var rows=new List<string[]>();var row=new List<string>();var cell=new System.Text.StringBuilder();bool quoted=false;
        for(int i=0;i<text.Length;i++){char c=text[i];if(c=='"'){if(quoted&&i+1<text.Length&&text[i+1]=='"'){cell.Append('"');i++;}else quoted=!quoted;}else if(c==','&&!quoted){row.Add(cell.ToString());cell.Clear();}else if((c=='\r'||c=='\n')&&!quoted){if(c=='\r'&&i+1<text.Length&&text[i+1]=='\n')i++;row.Add(cell.ToString());cell.Clear();if(row.Any(x=>x.Length>0))rows.Add(row.ToArray());row.Clear();}else cell.Append(c);}
        if(quoted)throw new InvalidOperationException("A CSV quoted field is incomplete.");row.Add(cell.ToString());if(row.Any(x=>x.Length>0))rows.Add(row.ToArray());return rows;
    }
    private void RenderAdminReports(Dictionary<string,object> data,int vendor)
    {
        var form=AdminCard(adminContents,"Report selection");var report=AdminSelect(form,"Report",new[]{"aging","revenue-by-partner","revenue-by-work-type","revenue-by-afe","sales-tax","crew-cost","1099-nec","1099-misc","1099-k","1099-category-audit","quickbooks-export-summary","quickbooks-export-preview"},"aging");
        var start=AdminField(form,"Period start (YYYY-MM-DD)",DateTime.Today.AddMonths(-1).ToString("yyyy-MM-dd"),10);var end=AdminField(form,"Period end (YYYY-MM-DD)",DateTime.Today.ToString("yyyy-MM-dd"),10);var year=AdminField(form,"Tax year",DateTime.Today.Year.ToString(),4);var output=new StackPanel();AdminData(output,data,0);form.Children.Add(output);
        Func<string> path=()=>"reports/vendor/"+vendor+"/"+AdminChoice(report)+"?periodStart="+AdminDate(start)+"&periodEnd="+AdminDate(end)+"&year="+Uri.EscapeDataString(year.Text);
        var previewOptions=new StackPanel{Visibility=Visibility.Collapsed};form.Children.Add(previewOptions);var previewFormat=AdminSelect(previewOptions,"QuickBooks preview format",new[]{"iif","zip"},"iif");
        form.Children.Add(StaffButton("Load report",async()=>{var result=await api.StaffingRead(path()+"&format="+(AdminChoice(report)=="quickbooks-export-preview"?AdminChoice(previewFormat):"json"));output.Children.Clear();AdminData(output,result,0);AdminExport(output,result,AdminChoice(report));}));
        var downloads=new List<Button>();
        foreach(var ext in new[]{"csv","pdf"}){var format=ext;var download=StaffButton("Download "+format.ToUpperInvariant(),()=>{if(AdminChoice(report).StartsWith("quickbooks-export-",StringComparison.Ordinal))throw new InvalidOperationException("Use the accounting export download controls for QuickBooks.");return AdminDownloadFile(path()+"&format="+format,AdminChoice(report)+"."+format);});downloads.Add(download);form.Children.Add(download);}
        report.SelectionChanged+=(sender,args)=>{var selected=args.AddedItems.OfType<KeyValuePair<string,string>>().Select(item=>item.Key).FirstOrDefault()??AdminChoice(report);var quickbooks=selected.StartsWith("quickbooks-export-",StringComparison.Ordinal);previewOptions.Visibility=selected=="quickbooks-export-preview"?Visibility.Visible:Visibility.Collapsed;foreach(var download in downloads)download.Visibility=quickbooks?Visibility.Collapsed:Visibility.Visible;};
        var accounting=AdminCard(adminContents,"Accounting exports and reconciliation");var provider=AdminSelect(accounting,"Provider",new[]{"quickbooks","openaccountant"},"quickbooks");
        var retry=AdminField(accounting,"Retry audit ID (optional)","",30);var resultPanel=new StackPanel();accounting.Children.Add(resultPanel);
        accounting.Children.Add(StaffButton("Push selected period to provider",async()=>{var basePath="reports/vendor/"+vendor+"/"+AdminChoice(provider)+"-push?periodStart="+AdminDate(start)+"&periodEnd="+AdminDate(end);long id;object body=long.TryParse(retry.Text,out id)?(object)new{retryFromAuditId=id}:new{};var result=await AdminOperation(basePath,body);resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        var invoice=AdminField(accounting,"Invoice ID for retry or undo","",30);
        accounting.Children.Add(StaffButton("Resync invoice to selected provider",async()=>{int id;if(!int.TryParse(invoice.Text,out id)||id<=0)throw new InvalidOperationException("Enter an invoice ID.");var result=await AdminOperation("reports/vendor/"+vendor+"/invoices/"+id+"/"+(AdminChoice(provider)=="quickbooks"?"qbo-resync":"oa-resync"),new{});resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        foreach(var ext in new[]{"iif","zip"}){var format=ext;accounting.Children.Add(StaffButton("Download QuickBooks "+format.ToUpperInvariant(),()=>AdminDownloadFile("reports/vendor/"+vendor+"/quickbooks-export?periodStart="+AdminDate(start)+"&periodEnd="+AdminDate(end)+"&format="+format,"quickbooks."+format)));}
        accounting.Children.Add(StaffButton("Download OpenAccountant CSV",()=>AdminDownloadFile("reports/vendor/"+vendor+"/openaccountant-export?periodStart="+AdminDate(start)+"&periodEnd="+AdminDate(end),"openaccountant.csv")));
        accounting.Children.Add(StaffButton("Load export audit",async()=>{var result=await api.StaffingRead("reports/exports/audit?vendorId="+vendor+"&limit=100");resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        accounting.Children.Add(StaffButton("Download export audit CSV",()=>AdminDownloadFile("reports/exports/audit/csv?vendorId="+vendor,"export-audit.csv")));
        var items=AdminCard(adminContents,"QuickBooks items");items.Children.Add(StaffButton("Load item map",async()=>{var result=await api.StaffingRead("reports/vendor/"+vendor+"/quickbooks/item-map");AdminData(items,result,0);}));
        items.Children.Add(StaffButton("Refresh item map",async()=>{var result=await AdminOperation("reports/vendor/"+vendor+"/quickbooks/item-map/refresh",new{});AdminData(items,result,0);}));
        items.Children.Add(StaffButton("Prepare missing items",async()=>{var result=await AdminOperation("reports/vendor/"+vendor+"/quickbooks/prepare-items",new{});AdminData(items,result,0);}));
        RenderAdminAccountMapping(vendor);
        RenderAdminAccountingConnections(vendor);
        RenderAdminTaxConsent(vendor);
    }
    private void RenderAdminAccountMapping(int vendor)
    {
        var form=AdminCard(adminContents,"QuickBooks account mapping");var type=AdminField(form,"Line type","",100);var name=AdminField(form,"Account name","",200);var number=AdminField(form,"Account number (optional)","",50);var resultPanel=new StackPanel();form.Children.Add(resultPanel);
        form.Children.Add(StaffButton("Load account mappings",async()=>{var result=await api.StaffingRead("reports/vendor/"+vendor+"/qb-account-mapping");resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        form.Children.Add(StaffButton("Save account mapping",async()=>{await AdminSave("reports/vendor/"+vendor+"/qb-account-mapping",new{lineType=type.Text.Trim(),accountName=name.Text.Trim(),accountNumber=number.Text.Trim().Length==0?null:number.Text.Trim()},HttpMethod.Put,async()=>{var result=await api.StaffingRead("reports/vendor/"+vendor+"/qb-account-mapping");resultPanel.Children.Clear();AdminData(resultPanel,result,0);});}));
        if(WorkHubApi.Text(desktopSession,"role")!="admin")return;
        form.Children.Add(StaffButton("Export mappings CSV",()=>AdminDownloadFile("reports/qb-account-mapping/csv","account-mappings.csv")));
        var csv=AdminField(form,"Mapping CSV","",1024*1024);csv.AcceptsReturn=true;csv.Height=120;csv.VerticalScrollBarVisibility=ScrollBarVisibility.Auto;string preview=null;
        csv.TextChanged+=(s,e)=>preview=null;
        form.Children.Add(StaffButton("Preview mapping CSV",async()=>{var result=await AdminOperation("reports/qb-account-mapping/csv",new{csv=csv.Text,dryRun=true});preview=csv.Text;resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        form.Children.Add(StaffButton("Apply reviewed mapping CSV",async()=>{if(preview==null||preview!=csv.Text)throw new InvalidOperationException("Preview the current CSV first.");var result=await AdminOperation("reports/qb-account-mapping/csv",new{csv=preview});preview=null;resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        form.Children.Add(StaffButton("Apply mapping to this vendor",async()=>{if(MessageBox.Show(window,"Apply this account mapping to the active vendor?","Review mapping",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;var result=await AdminOperation("reports/qb-account-mapping/bulk",new{vendorIds=new[]{vendor},partnerIds=new int[0],items=new[]{new{lineType=type.Text.Trim(),accountName=name.Text.Trim(),accountNumber=number.Text.Trim().Length==0?null:number.Text.Trim()}}});resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));
        var bulk=AdminField(form,"Bulk action ID to undo","",30);form.Children.Add(StaffButton("Load mapping bulk history",async()=>{var result=await api.StaffingRead("reports/qb-account-mapping/bulk-actions?limit=100");AdminData(resultPanel,result,0);}));
        form.Children.Add(StaffButton("Undo mapping bulk action",async()=>{long id;if(!long.TryParse(bulk.Text,out id)||id<=0)throw new InvalidOperationException("Enter a bulk action ID.");var result=await AdminOperation("reports/qb-account-mapping/bulk-actions/"+id+"/undo",new{});AdminData(resultPanel,result,0);}));
    }
    private void RenderAdminAccountingConnections(int vendor)
    {
        var form=AdminCard(adminContents,"Accounting connections");var results=new StackPanel();form.Children.Add(results);
        Func<Task> load=async()=>
        {
            var data=await api.StaffingRead("accounting/connections?vendorId="+vendor);results.Children.Clear();AdminData(results,data,0);
            foreach(var row in WorkHubApi.Rows(data,"items").Concat(WorkHubApi.Rows(data,"connections")))
            {
                var id=WorkHubApi.Get(row,"id");
                results.Children.Add(StaffButton("Disconnect "+WorkHubApi.Text(row,"provider"),async()=>{if(MessageBox.Show(window,"Disconnect this accounting provider?","Review disconnect",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;await AdminSave("accounting/connections/"+id+"?vendorId="+vendor,new{},HttpMethod.Delete,async()=>{await OpenNativeAdmin("/reports");});}));
            }
        };
        form.Children.Add(StaffButton("Load accounting connections",load));
        foreach(var provider in new[]{"qbo","oa"})
        {
            var selected=provider;
            form.Children.Add(StaffButton(selected=="qbo"?"Connect QuickBooks":"Connect OpenAccountant OAuth",async()=>
            {
                var session=desktopSession;if(!SameCompany(session,await api.Session()))throw new InvalidOperationException("Company changed.");
                var result=await api.StaffingRead("accounting/"+selected+"/connect?vendorId="+vendor+"&mode=json");Uri uri;
                if(!ReferenceEquals(session,desktopSession)||!Uri.TryCreate(WorkHubApi.Text(result,"authorizationUrl"),UriKind.Absolute,out uri)||uri.Scheme!=Uri.UriSchemeHttps||uri.UserInfo.Length>0)throw new InvalidOperationException("Provider authorization could not be opened.");
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
                adminStatus.Text="Complete provider authorization in your browser, then load accounting connections to verify the result.";
            }));
        }

        AdminNote(form,"OpenAccountant API key connection");var key=new PasswordBox{MinHeight=36,Margin=new Thickness(0,4,0,8)};System.Windows.Automation.AutomationProperties.SetName(key,"OpenAccountant API key");form.Children.Add(key);
        var baseUrl=AdminField(form,"OpenAccountant base URL (optional)","",500);
        form.Children.Add(StaffButton("Connect OpenAccountant API key",async()=>{if(string.IsNullOrWhiteSpace(key.Password))throw new InvalidOperationException("Enter the provider API key.");var payload=new Dictionary<string,object>{{"vendorId",vendor},{"apiKey",key.Password.Trim()}};if(baseUrl.Text.Trim().Length>0)payload["baseUrl"]=baseUrl.Text.Trim();await AdminOperation("accounting/oa/connect-api-key",payload);key.Password="";await load();}));
    }
    private void RenderAdminTaxConsent(int vendor)
    {
        var form=AdminCard(adminContents,"1099 electronic delivery consent");var email=AdminField(form,"Delivery email","",254);var resultPanel=new StackPanel();form.Children.Add(resultPanel);
        form.Children.Add(StaffButton("Load consent",async()=>{var data=await api.StaffingRead("vendors/"+vendor+"/e-delivery-consent");email.Text=WorkHubApi.Text(data,"consentEmail");resultPanel.Children.Clear();AdminData(resultPanel,data,0);}));
        foreach(var value in new[]{true,false}){var consent=value;form.Children.Add(StaffButton(consent?"Consent to electronic delivery":"Revoke electronic delivery consent",async()=>{if(MessageBox.Show(window,consent?"Consent to electronic 1099 delivery at "+email.Text+"?":"Revoke electronic 1099 delivery consent?","Review delivery consent",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;var result=await AdminOperation("vendors/"+vendor+"/e-delivery-consent",new{consent,email=consent?email.Text.Trim():null});resultPanel.Children.Clear();AdminData(resultPanel,result,0);}));}
    }

}
