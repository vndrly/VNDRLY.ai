using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Mail;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using System.Web.Script.Serialization;

internal sealed partial class WorkHubDesk
{
    private static readonly string[] StaffRoles = { "office", "field_employee", "foreman", "gatekeeper", "gate_supervisor" };
    private sealed class StaffingPerson
    {
        internal int Id, UserId, AtomicId;
        internal string First, Last, Email, Phone, Job, Photo, Legacy, Employer, CompanyId, WorkerId, Enrollment;
        internal Dictionary<string, object> PendingBody;
        internal string PendingDraft, PendingScope;
        internal bool Admin, Administrative, CreationUnknown, PendingAccess;
        internal string[] Tags = new string[0], Roles = new string[0];
        internal int[] Sites = new int[0];
        internal string Name { get { return (First + " " + Last).Trim(); } }
        internal bool Managed { get { return !string.IsNullOrEmpty(CompanyId); } }
    }
    private sealed class StaffingReview
    {
        internal StaffingPerson Record;
        internal Dictionary<string, object> Profile;
        internal string[] Roles;
        internal int[] Sites;
        internal bool AccessChanged, ProfileSaved;
        internal int OriginalId, SavedId, Vendor;
        internal string Scope, Draft;
        internal Dictionary<string, object> Baseline;
        internal DateTime Expires;
    }
    private Border staffingSurface;
    private StackPanel staffingContents;
    private TextBlock staffingStatus, staffingReviewText;
    private Button staffingConfirm;
    private string staffingReturnTitle, staffingReturnStatus;
    private int staffingVendor;
    private bool staffingCanEdit, staffingCanManageContractors;
    private HashSet<string> staffingCategories = new HashSet<string>();
    private List<StaffingPerson> staffingPeople = new List<StaffingPerson>();
    private Dictionary<int, string> staffingSites = new Dictionary<int, string>();
    private Dictionary<int, string> contractorSites = new Dictionary<int, string>();
    private readonly Dictionary<string, string> staffingEmployers = new Dictionary<string, string>();
    private readonly Dictionary<string, string> staffingCompanyNames = new Dictionary<string, string>();
    private readonly Dictionary<string, TextBox> staffingFields = new Dictionary<string, TextBox>();
    private readonly Dictionary<string, CheckBox> staffingRoleBoxes = new Dictionary<string, CheckBox>();
    private readonly Dictionary<int, CheckBox> staffingSiteBoxes = new Dictionary<int, CheckBox>();
    private StaffingPerson staffingEdit;
    private StaffingReview staffingReview;
    private bool staffingSaving;
    private bool StaffingIsOpen { get { return staffingSurface != null && staffingSurface.Visibility == Visibility.Visible; } }

    private void InitializeStaffing()
    {
        var body = new DockPanel { Margin = new Thickness(14), LastChildFill = true };
        var header = new DockPanel { LastChildFill = true, Margin = new Thickness(0, 0, 0, 9) };
        var close = StaffButton("Close", () => { CloseStaffing(); return Task.FromResult(false); });
        AutomationProperties.SetName(close, "Close Staffing");
        DockPanel.SetDock(close, Dock.Right);
        header.Children.Add(close);
        var reload = StaffButton("Refresh", OpenStaffing);
        DockPanel.SetDock(reload, Dock.Right);
        header.Children.Add(reload);
        header.Children.Add(new TextBlock { Text = "Company roster", VerticalAlignment = VerticalAlignment.Center });
        DockPanel.SetDock(header, Dock.Top);
        body.Children.Add(header);
        staffingStatus = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 4, 0, 0) };
        AutomationProperties.SetAutomationId(staffingStatus, "StaffingStatus");
        DockPanel.SetDock(staffingStatus, Dock.Bottom);
        body.Children.Add(staffingStatus);
        staffingContents = new StackPanel();
        body.Children.Add(new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled, Content = staffingContents });
        staffingSurface = new Border { Visibility = Visibility.Collapsed, CornerRadius = new CornerRadius(15),
            BorderThickness = new Thickness(1), Background = new SolidColorBrush(Color.FromRgb(24, 37, 55)), Child = body };
        AutomationProperties.SetAutomationId(staffingSurface, "StaffingCard");
        staffingSurface.SetResourceReference(Border.BorderBrushProperty, "ControlEdgeBrush");
        ApplyAdminFormTheme(staffingSurface);
        Grid.SetRow(staffingSurface, 2);
        Grid.SetRowSpan(staffingSurface, 2);
        Panel.SetZIndex(staffingSurface, 20);
        ((Grid)calendarPanel).Children.Add(staffingSurface);
    }

    private static void ApplyAdminFormTheme(FrameworkElement surface)
    {
        var check = new Style(typeof(CheckBox));
        check.Setters.Add(new Setter(Control.ForegroundProperty, new SolidColorBrush(Color.FromRgb(236, 236, 236))));
        check.Setters.Add(new Setter(Control.PaddingProperty, new Thickness(4, 2, 0, 2)));
        surface.Resources[typeof(CheckBox)] = check;
    }

    private Button StaffButton(string label, Func<Task> action)
    {
        var button = new Button { Content = label, Margin = new Thickness(0, 0, 5, 3) };
        button.SetResourceReference(FrameworkElement.StyleProperty, "GlassButton");
        button.Click += async (sender, args) => await Run(action);
        return button;
    }

    private static string StaffRoleName(string value)
    {
        switch (value)
        {
            case "gatekeeper": return "Gatekeeper";
            case "gate_supervisor": return "Gate Supervisor";
            case "field_employee": return "Field Employee";
            case "foreman": return "Foreman";
            case "office": return "Office Staff";
            default: return value ?? "";
        }
    }

    private static IEnumerable<T> StaffValues<T>(Dictionary<string, object> row, string key)
    {
        return (WorkHubApi.Get(row, key) as System.Collections.IEnumerable ?? new object[0]).OfType<T>();
    }

    private async Task<Dictionary<string, object>> StaffRead(string path)
    {
        try { return await api.StaffingRead(path); }
        catch (WorkHubRequestException error)
        {
            if (error.Status != HttpStatusCode.Forbidden && error.Status != HttpStatusCode.NotFound) throw;
            return null;
        }
    }

    private async Task<string> OpenStaffing()
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        var session = desktopSession;
        var vendor = WorkHubApi.Number(session, "vendorId");
        if (vendor <= 0) return "This login has no active vendor company for the Staffing card.";
        var prefix = "vendors/" + vendor + "/";
        var directTask = StaffRead("vendor-contacts?vendorId=" + vendor);
        var fieldTask = StaffRead("field-employees?vendorId=" + vendor + "&includeInactive=true");
        var accessTask = StaffRead(prefix + "people-access");
        var managedTask = StaffRead(prefix + "managed-subcontractors");
        var teamTask = StaffRead("orgs/vendor/" + vendor + "/members");
        var operationsTask = StaffRead("company-operations?vendorId=" + vendor);
        await Task.WhenAll(directTask, fieldTask, accessTask, managedTask, teamTask, operationsTask);
        staffingCategories = new HashSet<string>(StaffValues<string>(operationsTask.Result, "categories"));
        if (closed || !ReferenceEquals(session, desktopSession) || !SameCompany(session, await api.Session()))
            return "The active company changed.";
        if (directTask.Result == null && fieldTask.Result == null && managedTask.Result == null && teamTask.Result == null)
            return "VNDRLY did not grant this login access to the company Staffing card.";

        staffingVendor = vendor;
        staffingCanEdit = accessTask.Result != null;
        staffingCanManageContractors = managedTask.Result != null;
        var permissions = WorkHubApi.Rows(accessTask.Result, "people").ToDictionary(row => WorkHubApi.Number(row, "vendorPeopleId"));
        staffingSites = StaffSiteNames(accessTask.Result, "eligibleSites");
        contractorSites = StaffSiteNames(managedTask.Result, "sites");
        var people = new List<StaffingPerson>();
        foreach (var row in WorkHubApi.Rows(directTask.Result, "items").Concat(WorkHubApi.Rows(fieldTask.Result, "items"))
            .Where(row => WorkHubApi.Number(row, "vendorId") == vendor)
            .GroupBy(row => WorkHubApi.Number(row, "id")).Select(group => group.Last()))
        {
            var id = WorkHubApi.Number(row, "id");
            Dictionary<string, object> access;
            permissions.TryGetValue(id, out access);
            var legacy = WorkHubApi.Text(row, "vendorRole");
            var roles = StaffValues<string>(access, "operationalRoles").ToArray();
            if (roles.Length == 0 && access == null)
                roles = legacy == "both" ? new[] { "office", "field_employee" } :
                    legacy == "field" ? new[] { "field_employee" } : StaffRoles.Contains(legacy) ? new[] { legacy } : new string[0];
            people.Add(new StaffingPerson { Id = id, UserId = WorkHubApi.Number(row, "userId"),
                First = WorkHubApi.Text(row, "firstName"), Last = WorkHubApi.Text(row, "lastName"), Email = WorkHubApi.Text(row, "email"),

                Phone = WorkHubApi.Text(row, "phone"), Job = WorkHubApi.Text(row, "jobTitle"), Legacy = legacy,
                Admin = true.Equals(WorkHubApi.Get(access, "isAdmin")) || legacy == "admin",
                Tags = StaffValues<string>(row, "roles").ToArray(), Roles = roles, Sites = StaffValues<int>(access, "siteLocationIds").ToArray() });
        }
        foreach (var member in WorkHubApi.Rows(teamTask.Result, "members").Concat(WorkHubApi.Rows(teamTask.Result, "items")))
        {
            var role = WorkHubApi.Text(member, "role");
            if (role != "admin" && role != "member" && role != "ap") continue;
            var id = WorkHubApi.Number(member, "userId");
            var email = WorkHubApi.Text(member, "username");
            var existing = people.FirstOrDefault(person => (id > 0 && id == person.UserId) ||
                (email.Length > 0 && string.Equals(email, person.Email, StringComparison.OrdinalIgnoreCase)));
            if (existing != null)
            {
                existing.Administrative = true;
                if (role == "admin") existing.Admin = true;
                continue;
            }
            if (id <= 0 || email.Length == 0) continue;
            var name = WorkHubApi.Text(member, "displayName").Split(new[] { ' ' }, 2);
            people.Add(new StaffingPerson { UserId = id, Email = email, First = name[0],
                Last = name.Length == 2 ? name[1] : "", Phone = WorkHubApi.Text(member, "phone"),
                Admin = role == "admin", Administrative = true, Roles = new[] { "office" } });
        }
        staffingEmployers.Clear();
        staffingCompanyNames.Clear();
        foreach (var employer in WorkHubApi.Rows(managedTask.Result, "items"))
        {
            var employerId = WorkHubApi.Text(employer, "id");
            var employerName = WorkHubApi.Text(employer, "name");
            if (employerId.Length == 0) continue;
            staffingCompanyNames[employerId] = employerName;
            if (WorkHubApi.Text(employer, "status") == "managed") staffingEmployers[employerId] = employerName;
            foreach (var worker in WorkHubApi.Rows(employer, "workers").Where(row => WorkHubApi.Text(row, "status") == "active"))
            {
                var role = WorkHubApi.Text(worker, "role");
                people.Add(new StaffingPerson { First = WorkHubApi.Text(worker, "name"), Last = "",
                    Email = WorkHubApi.Text(worker, "email"), CompanyId = employerId, Employer = employerName,
                    WorkerId = WorkHubApi.Text(worker, "id"), Roles = role.Length == 0 ? new string[0] : new[] { role },
                    Sites = StaffValues<int>(worker, "siteIds").ToArray(), Enrollment = WorkHubApi.Text(worker, "invitationState") });
            }
        }
        staffingPeople = people.OrderBy(person => person.Name, StringComparer.OrdinalIgnoreCase).ToList();
        if (!StaffingIsOpen)
        {
            staffingReturnTitle = deskTitle.Text;
            staffingReturnStatus = deskStatus.Text;
        }
        staffingSurface.Visibility = Visibility.Visible;
        UpdateWorkspaceShortcuts();
        deskTitle.Text = companyName.Text + " Staffing";
        ShowStaffingRoster();
        var summary = "Opened " + companyName.Text + " Staffing with " + staffingPeople.Count(person => !person.Managed) +
            " direct profiles" + (staffingCanManageContractors ? " and " + staffingPeople.Count(person => person.Managed) + " managed contractors" : "") + ".";
        staffingStatus.Text = summary;
        return summary;
    }

    private static Dictionary<int, string> StaffSiteNames(Dictionary<string, object> data, string key)
    {
        return WorkHubApi.Rows(data, key).Where(row => WorkHubApi.Number(row, "id") > 0)
            .ToDictionary(row => WorkHubApi.Number(row, "id"), row => WorkHubApi.Text(row, "name"));
    }

    private void CloseStaffing()
    {
        if (!StaffingIsOpen) return;
        staffingSurface.Visibility = Visibility.Collapsed;
        UpdateWorkspaceShortcuts();
        staffingContents.Children.Clear();
        staffingPeople.Clear();
        ClearStaffEditor();
        deskTitle.Text = staffingReturnTitle;
        deskStatus.Text = staffingReturnStatus;
    }

    private void ClearStaffEditor()
    {
        staffingEdit = null;
        staffingReview = null;
        staffingFields.Clear();
        staffingRoleBoxes.Clear();
        staffingSiteBoxes.Clear();
        staffingConfirm = null;
        staffingReviewText = null;
    }

    private void ShowStaffingRoster()
    {
        if (staffingSaving) return;
        ClearStaffEditor();
        staffingContents.Children.Clear();
        var direct = staffingPeople.Where(person => !person.Managed).ToArray();
        if (staffingCanEdit || direct.Any(person => person.Administrative))
            StaffGroup("Administrative Team", direct.Where(person => person.Administrative || person.Tags.Contains("Administrative Team")),
                staffingCanEdit ? "Team Member" : null);
        StaffGroup("Staff Positions", direct.Where(person => person.Id > 0 && !person.Tags.Contains("Administrative Team") &&
            (person.Admin || person.Roles.Contains("office") || (person.Roles.Length == 0 && string.IsNullOrEmpty(person.Legacy)))),
            staffingCanEdit ? "Office Staff" : null);
        var supervisors = direct.Where(person => person.Roles.Contains("gate_supervisor") || person.Legacy == "gate_supervisor").ToArray();
        var keepers = direct.Where(person => !supervisors.Contains(person) && (person.Roles.Contains("gatekeeper") || person.Legacy == "gatekeeper")).ToArray();
        if (staffingCategories.Contains("gate") || supervisors.Length + keepers.Length > 0 || staffingCategories.Count == 0)
        {
            StaffGroup("Gate Supervisors", supervisors, staffingCanEdit ? "Gate Supervisor" : null);
            StaffGroup("Gatekeepers", keepers, staffingCanEdit ? "Gatekeeper" : null);
        }
        var drivers = direct.Where(person => person.Tags.Any(tag => new[] { "driver", "dispatch", "dispatcher" }.Contains(GateWords(tag)))).ToArray();
        var field = direct.Where(person => person.Tags.Contains("Field Worker") || (!drivers.Contains(person) &&
            (person.Roles.Contains("field_employee") || person.Roles.Contains("foreman")))).ToArray();
        if (staffingCategories.Contains("field") || field.Length > 0) StaffGroup("Field Crew", field, staffingCanEdit ? "Field Worker" : null);
        if (staffingCategories.Contains("fleet") || drivers.Length > 0) StaffGroup("Drivers", drivers, staffingCanEdit ? "Driver" : null);
        if (staffingCanManageContractors)
        {
            var managed = staffingPeople.Where(person => person.Managed).ToArray();
            var groups = new StackPanel { Margin = new Thickness(9, 2, 4, 4) };
            foreach (var employer in staffingCompanyNames.OrderBy(pair => pair.Value))
            {
                var key = employer.Key;
                var people = managed.Where(person => person.CompanyId == key).ToArray();
                groups.Children.Add(StaffGroupBody(employer.Value, people,
                    staffingEmployers.ContainsKey(key) ? StaffButton("Add Contract Employee", () => Task.FromResult(StartContractor(key))) : null));
            }
            staffingContents.Children.Add(StaffExpander("Vendor Managed", managed.Length, groups));
        }
    }

    private void StaffGroup(string title, IEnumerable<StaffingPerson> source, string add)
    {
        var create = add == null ? null : StaffButton("Add " + add, () => Task.FromResult(StartEmployee(add)));
        staffingContents.Children.Add(StaffGroupBody(title, source.ToArray(), create));
    }

    private FrameworkElement StaffGroupBody(string title, StaffingPerson[] people, Button create)
    {
        var line = new DockPanel { LastChildFill = true, Margin = new Thickness(0, 0, 0, 5) };
        if (create != null)
        {
            DockPanel.SetDock(create, Dock.Right);
            line.Children.Add(create);
        }
        var list = new StackPanel { Margin = new Thickness(8, 0, 0, 3) };
        if (people.Length == 0) list.Children.Add(new TextBlock { Text = "No profiles in this group." });
        foreach (var profile in people)
        {
            var person = profile;
            var label = person.Name + (string.IsNullOrEmpty(person.Job) ? "" : "  ·  " + person.Job);
            if (person.Managed) label += "  ·  " + (person.Roles.Length == 0 ? "No assigned role" : StaffRoleName(person.Roles[0])) +
                (person.Enrollment == "claimed" ? "  ·  Accepted" : "");
            var item = StaffButton(label, () => LoadStaffProfile(person));
            item.HorizontalContentAlignment = HorizontalAlignment.Left;
            list.Children.Add(item);
        }
        line.Children.Add(StaffExpander(title, people.Length, list));
        return line;
    }

    private static Expander StaffExpander(string title, int count, UIElement body)
    {
        return new Expander { Header = title + " (" + count + ")", Content = body, Padding = new Thickness(5),
            Foreground = Brushes.White, FontWeight = FontWeights.SemiBold };
    }
    private string StartEmployee(string requested)
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        if (!staffingCanEdit) return "This login can’t add employee profiles.";
        var recovered = RestorePendingStaffing();
        if (recovered != null) return recovered;
        var category = StaffRoles.FirstOrDefault(role => GateWords(StaffRoleName(role)) == GateWords(requested ?? ""));
        var team = GateWords(requested ?? "") == "team member";
        var fieldDuty = GateWords(requested ?? "");
        var duty = fieldDuty == "driver" ? "Driver" : fieldDuty == "field worker" ? "Field Worker" : "";
        var roleLabel = team ? "Team Member" : duty.Length > 0 ? duty : category == null ? "" : StaffRoleName(category);
        var draft = new StaffingPerson { Job = roleLabel, Roles = team ? new[] { "office" } : duty.Length > 0 ? new[] { "field_employee" } :
            category == null ? new string[0] : new[] { category }, Tags = team ? new[] { "Administrative Team" } :
            duty.Length > 0 ? new[] { duty } : new string[0] };
        ShowStaffProfile(draft);
        return "Opened the new employee form. Enter the employee details, then review.";
    }

    private string StartContractor(string employer)
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        var recovered = RestorePendingStaffing();
        if (recovered != null) return recovered;
        string name;
        if (!staffingCanManageContractors || !staffingEmployers.TryGetValue(employer, out name))
            return "Choose an available managed subcontractor company first.";
        ShowStaffProfile(new StaffingPerson { Employer = name, CompanyId = employer, Roles = new[] { "gatekeeper" } });
        return "Opened the new contract employee form for " + name + ".";
    }

    private async Task<string> LoadStaffProfile(StaffingPerson person)
    {
        if (!person.Managed) { var recovered = RestorePendingStaffing(); if (recovered != null) return recovered; }
        if (staffingSaving) return "A staffing save is still in progress.";
        if (!person.Managed && person.Id > 0 && staffingCanEdit)
        {
            var scope = StaffScope(desktopSession);
            var data = await api.StaffingRead("vendors/" + staffingVendor + "/staff-profile-actions?profileId=" + person.Id);
            if (scope != StaffScope(desktopSession) || !StaffingIsOpen) return "The active company changed.";
            var profile = WorkHubApi.Get(data, "profile") as Dictionary<string, object>;
            var access = WorkHubApi.Get(data, "access") as Dictionary<string, object>;
            if (WorkHubApi.Number(data, "vendorId") != staffingVendor || WorkHubApi.Number(profile, "id") != person.Id || access == null)
                return "The exact canonical staff profile is not available.";
            person.First = WorkHubApi.Text(profile, "firstName"); person.Last = WorkHubApi.Text(profile, "lastName");
            person.Email = WorkHubApi.Text(profile, "email"); person.Phone = WorkHubApi.Text(profile, "phone"); person.Job = WorkHubApi.Text(profile, "jobTitle"); person.Photo = WorkHubApi.Text(profile, "photoUrl");
            person.Tags = StaffValues<string>(profile, "roles").ToArray(); person.Roles = StaffValues<string>(access, "operationalRoles").ToArray(); person.Sites = StaffValues<int>(access, "siteLocationIds").ToArray(); person.Admin = true.Equals(WorkHubApi.Get(access, "isAdmin"));
        }
        return ShowStaffProfile(person);
    }

    private string ShowStaffProfile(StaffingPerson person)
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        ClearStaffEditor();
        staffingEdit = person;
        staffingContents.Children.Clear();
        bool editing = person.Id > 0 || person.UserId > 0 || !string.IsNullOrEmpty(person.WorkerId);
        bool writable = person.Managed ? staffingCanManageContractors && staffingEmployers.ContainsKey(person.CompanyId) : staffingCanEdit;
        staffingContents.Children.Add(StaffButton("Back to roster", () => { ShowStaffingRoster(); staffingStatus.Text = ""; return Task.FromResult(false); }));
        staffingContents.Children.Add(new TextBlock { Text = editing ? person.Name : person.Managed ? "Add Contract Employee" : "Add Employee",
            FontSize = 18, FontWeight = FontWeights.SemiBold, Margin = new Thickness(0, 4, 0, 6) });
        if (person.Managed)
        {
            staffingContents.Children.Add(new TextBlock { Text = person.Employer });
            AddStaffField("Name", person.First, !writable || editing, 160);
            AddStaffField("Email", (person.Email ?? "").EndsWith("@unenrolled.invalid", StringComparison.OrdinalIgnoreCase) ? "" : person.Email,
                !writable || editing, 320);
        }
        else
        {
            AddStaffField("First name", person.First, !writable, 100);
            AddStaffField("Last name", person.Last, !writable, 100);
            AddStaffField("Email", person.Email, !writable || (person.Id == 0 && person.UserId > 0), 320);
            AddStaffField("Phone", person.Phone, !writable, 32);
            AddStaffField("Job title", person.Job, !writable, 120);
        }
        staffingContents.Children.Add(new TextBlock { Text = "Operational roles", Margin = new Thickness(0, 7, 0, 3) });
        var availableRoles = person.Managed ? StaffRoles.Where(role => role == "gatekeeper" || role == "gate_supervisor") : StaffRoles;
        foreach (var role in availableRoles)
        {
            var check = new CheckBox { Content = StaffRoleName(role), IsChecked = person.Roles.Contains(role),
                IsEnabled = writable, Foreground = Brushes.White, Margin = new Thickness(0, 0, 0, 4) };
            check.Click += (sender, args) =>
            {
                if (person.Managed && check.IsChecked == true)
                    foreach (var other in staffingRoleBoxes.Values.Where(other => other != check)) other.IsChecked = false;
                InvalidateStaffingReview();
            };
            staffingRoleBoxes.Add(role, check);
            staffingContents.Children.Add(check);
        }
        if (person.Admin)
            staffingContents.Children.Add(new TextBlock { Text = "Site access follows the company administrator membership.", TextWrapping = TextWrapping.Wrap });
        else
        {
            staffingContents.Children.Add(new TextBlock { Text = "Site access", Margin = new Thickness(0, 7, 0, 3) });
            var sites = person.Managed ? contractorSites : staffingSites;
            foreach (var site in sites.OrderBy(pair => pair.Value))
            {
                var check = new CheckBox { Content = site.Value, IsChecked = person.Sites.Contains(site.Key),
                    IsEnabled = writable, Foreground = Brushes.White, Margin = new Thickness(0, 0, 0, 4) };
                check.Click += (sender, args) => InvalidateStaffingReview();
                staffingSiteBoxes.Add(site.Key, check);
                staffingContents.Children.Add(check);
            }
        }
        if (writable)
        {
            var actions = new WrapPanel { Margin = new Thickness(0, 8, 0, 0) };
            actions.Children.Add(StaffButton("Review changes", PrepareStaffingReview));
            staffingConfirm = StaffButton("Confirm save", SaveStaffingReview);
            staffingConfirm.Visibility = Visibility.Collapsed;
            actions.Children.Add(staffingConfirm);
            staffingContents.Children.Add(actions);
            staffingReviewText = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3, 0, 6) };
            AutomationProperties.SetAutomationId(staffingReviewText, "StaffingReview");
            staffingContents.Children.Add(staffingReviewText);
        }
        staffingStatus.Text = writable ? "" : "This login has read access for this profile.";
        return editing ? "Opened the profile for " + person.Name + "." : "Opened the new profile form.";
    }

    private void AddStaffField(string label, string value, bool readOnly, int maxLength)
    {
        var field = new TextBox { Text = value ?? "", IsReadOnly = readOnly, MaxLength = maxLength, Margin = new Thickness(0, 0, 0, 5) };
        field.SetResourceReference(FrameworkElement.StyleProperty, "GlassInput");
        AutomationProperties.SetName(field, label);
        staffingContents.Children.Add(new TextBlock { Text = label });
        staffingContents.Children.Add(field);
        staffingFields.Add(label.ToLowerInvariant(), field);
        field.TextChanged += (sender, args) => InvalidateStaffingReview();
    }

    private string StaffField(string field)
    {
        TextBox input;
        return staffingFields.TryGetValue(field, out input) ? input.Text.Trim() : "";
    }

    private void InvalidateStaffingReview()
    {
        staffingReview = null;
        if (staffingConfirm != null) staffingConfirm.Visibility = Visibility.Collapsed;
        if (staffingReviewText != null) staffingReviewText.Text = "";
    }

    private async Task<string> PrepareStaffingReview()
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        var person = staffingEdit;
        if (person == null || staffingConfirm == null) return "Open an editable staffing profile first.";
        if (person.CreationUnknown) return "The previous creation result is unknown. Refresh the roster before creating again.";
        string first = StaffField(person.Managed ? "name" : "first name");
        string last = person.Managed ? "" : StaffField("last name");
        string email = StaffField("email");
        var roles = staffingRoleBoxes.Where(pair => pair.Value.IsChecked == true).Select(pair => pair.Key).ToArray();
        var sites = staffingSiteBoxes.Where(pair => pair.Value.IsChecked == true).Select(pair => pair.Key).ToArray();
        if (first.Length == 0 || (!person.Managed && last.Length == 0))
            return staffingStatus.Text = person.Managed ? "Enter the contract employee’s name." : "Enter the employee’s first and last name.";
        if (!person.Managed || email.Length > 0)
        {
            try { if (new MailAddress(email).Address != email) throw new FormatException(); }
            catch (FormatException) { return staffingStatus.Text = "Enter a valid email address."; }
        }
        if (person.Managed && (roles.Length != 1 || sites.Length == 0))
            return staffingStatus.Text = "Choose one contractor role and at least one authorized site.";
        if (!person.Managed && person.Id == 0 && !person.Admin && roles.Length == 0)
            return staffingStatus.Text = "Choose an operational role for the new employee.";
        if (!person.Managed && !person.Admin && (roles.Contains("gatekeeper") || roles.Contains("gate_supervisor")) && sites.Length == 0)
            return staffingStatus.Text = "Choose the site access for this Gate role.";
        if (!person.Managed && person.Id == 0 && person.UserId == 0 && staffingPeople.Any(existing =>
            !existing.Managed && string.Equals(email, existing.Email, StringComparison.OrdinalIgnoreCase)))
            return staffingStatus.Text = "An employee profile already uses that email. Open the existing profile.";
        var payload = new Dictionary<string, object>();
        if (person.Managed)
        {
            payload.Add("role", roles[0]);
            payload.Add("siteIds", sites);
            if (string.IsNullOrEmpty(person.WorkerId))
            {
                payload.Add("name", first);
                if (email.Length > 0) payload.Add("email", email);
                payload.Add("sendInvitation", false);

            }
        }
        else
        {
            payload.Add("firstName", first);
            payload.Add("lastName", last);
            payload.Add("email", email);
            payload.Add("jobTitle", StaffField("job title"));
            payload.Add("phone", StaffField("phone").Length == 0 ? null : StaffField("phone"));
            payload.Add("roles", person.Tags);
            if (person.Id == 0 && person.UserId == 0)
                payload.Add("vendorRole", roles.Contains("gatekeeper") || roles.Contains("gate_supervisor") ? "gatekeeper" :
                    roles.Contains("field_employee") || roles.Contains("foreman") ? "field" : "office");
        }
        bool accessChanged = !new HashSet<string>(person.Roles).SetEquals(roles) ||
            !new HashSet<int>(person.Sites).SetEquals(sites) || person.Id == 0 || person.PendingAccess;
        var reviewScope = StaffScope(desktopSession);
        var draftStamp = StaffDraft();
        Dictionary<string, object> baseline = null;
        if (!person.Managed)
        {
            baseline = await api.StaffingRead("vendors/" + staffingVendor + "/staff-profile-actions?profileId=" + (person.Id > 0 ? person.Id.ToString() : "null"));
            if (reviewScope != StaffScope(desktopSession) || staffingEdit != person || draftStamp != StaffDraft() || !StaffingIsOpen)
                return "The staff draft or company changed. Review again.";
            if (WorkHubApi.Number(baseline, "vendorId") != staffingVendor || WorkHubApi.Text(baseline, "fingerprint").Length == 0)
                return "The canonical staff baseline is not available.";
            payload["photoUrl"] = person.Photo;
        }
        staffingReview = new StaffingReview { Baseline = baseline, Record = person, Profile = payload, Roles = roles, Sites = sites, OriginalId = person.Id, AccessChanged = accessChanged, Vendor = staffingVendor, Scope = StaffScope(desktopSession), Draft = StaffDraft(), Expires = DateTime.UtcNow.AddMinutes(2) };
        var authorizedSites = person.Managed ? contractorSites : staffingSites;
        staffingReviewText.Text = "Review " + (person.Managed ? person.Employer + " contract employee " : "employee ") +
            (first + " " + last).Trim() + (email.Length == 0 ? "" : " · " + email) +
            "\nRoles: " + (roles.Length == 0 ? "None selected" : string.Join(", ", roles.Select(StaffRoleName))) +
            "\nSites: " + (person.Admin ? "Company administrator access" : sites.Length == 0 ? "None selected" :
                string.Join(", ", sites.Select(id => authorizedSites[id]))) +
            (person.Managed ? "" : "\nJob title: " + StaffField("job title") + "\nPhone: " + StaffField("phone"));
        staffingConfirm.Visibility = Visibility.Visible;
        staffingStatus.Text = "Review the changes, then confirm the save.";
        return staffingReviewText.Text + "\nConfirm to save.";
    }

    private string StaffPendingKey()
    {
        return WorkHubApi.Number(desktopSession, "userId") + ":" + WorkHubApi.Number(desktopSession, "id") + ":" + staffingVendor + ":" + WorkHubApi.Number(desktopSession, "activeMembershipId");
    }

    private string RestorePendingStaffing()
    {
        var raw = StaffingPendingStore.Load(StaffPendingKey());
        if (raw == null) return null;
        var saved = new JavaScriptSerializer().DeserializeObject(raw) as Dictionary<string, object>;
        if (WorkHubApi.Text(saved, "scope") != StaffScope(desktopSession))
            return "An unresolved staff operation belongs to a changed account or role. Its identity is retained. Inspect the original profile before another create.";
        if (WorkHubApi.Text(saved, "kind").Length > 0)
        {
            var legacyProfile = WorkHubApi.Get(saved, "profile") as Dictionary<string, object>;
            var managed = WorkHubApi.Text(saved, "kind") == "managed";
            var legacyPerson = new StaffingPerson { Id = WorkHubApi.Number(saved, "profileId"), UserId = WorkHubApi.Number(saved, "userId"),
                CompanyId = WorkHubApi.Text(saved, "companyId"), Employer = WorkHubApi.Text(saved, "employer"), WorkerId = WorkHubApi.Text(saved, "workerId"),
                Admin = true.Equals(WorkHubApi.Get(saved, "admin")), First = WorkHubApi.Text(legacyProfile, managed ? "name" : "firstName"), Last = managed ? "" : WorkHubApi.Text(legacyProfile, "lastName"),
                Email = WorkHubApi.Text(legacyProfile, "email"), Phone = WorkHubApi.Text(legacyProfile, "phone"), Job = WorkHubApi.Text(legacyProfile, "jobTitle"),
                Photo = WorkHubApi.Text(legacyProfile, "photoUrl"), Tags = StaffValues<string>(legacyProfile, "roles").ToArray(),
                Roles = StaffValues<string>(saved, "roles").ToArray(), Sites = StaffValues<int>(saved, "sites").ToArray() };
            if (true.Equals(WorkHubApi.Get(saved, "unknown")) && (managed ? string.IsNullOrEmpty(legacyPerson.WorkerId) : legacyPerson.Id <= 0))
            {
                if (managed) legacyPerson.CreationUnknown = true;
                else
                {
                    // Only an existing account's exact canonical user linkage can
                    // identify this separate path. Contractor names are not provenance.
                    var matches = staffingPeople.Where(row => !row.Managed && legacyPerson.UserId > 0 &&
                        row.UserId == legacyPerson.UserId && row.Email == legacyPerson.Email).ToArray();
                    if (matches.Length == 1) legacyPerson.Id = matches[0].Id;
                    else legacyPerson.CreationUnknown = true;
                }
            }
            ShowStaffProfile(legacyPerson);
            return legacyPerson.CreationUnknown ? "The prior contractor or account-link result is unknown. Refresh the roster; no new creation is allowed until the exact saved record is identified." :
                "Restored the original contractor or existing-account profile. Review the exact saved identity before continuing.";
        }
        var body = WorkHubApi.Get(saved, "body") as Dictionary<string, object>;
        var profile = WorkHubApi.Get(body, "profile") as Dictionary<string, object>;
        var access = WorkHubApi.Get(body, "access") as Dictionary<string, object>;
        var draft = WorkHubApi.Text(saved, "draft");
        var original = new JavaScriptSerializer().DeserializeObject(draft) as Dictionary<string, object>;
        var identity = WorkHubApi.Get(original, "person") as Dictionary<string, object>;
        if (profile == null || access == null || WorkHubApi.Text(body, "operationId").Length == 0)
            throw new InvalidOperationException("The pending staff operation checkpoint is invalid. No new create can be sent.");
        var person = new StaffingPerson { Id = WorkHubApi.Number(body, "profileId"), UserId = WorkHubApi.Number(identity, "UserId"), Admin = true.Equals(WorkHubApi.Get(identity, "Admin")),
            First = WorkHubApi.Text(profile, "firstName"), Last = WorkHubApi.Text(profile, "lastName"), Email = WorkHubApi.Text(profile, "email"),
            Phone = WorkHubApi.Text(profile, "phone"), Job = WorkHubApi.Text(profile, "jobTitle"), Photo = WorkHubApi.Text(profile, "photoUrl"),
            Tags = StaffValues<string>(profile, "roles").ToArray(), Roles = StaffValues<string>(access, "operationalRoles").ToArray(), Sites = StaffValues<int>(access, "siteLocationIds").ToArray(),
            PendingBody = body, PendingDraft = draft, PendingScope = WorkHubApi.Text(saved, "scope") };
        ShowStaffProfile(person);
        foreach (var field in WorkHubApi.Rows(original, "fields"))
        {
            TextBox input;
            if (staffingFields.TryGetValue(WorkHubApi.Text(field, "key"), out input)) input.Text = WorkHubApi.Text(field, "value");
        }
        return "Restored the exact unresolved staff draft. Review it to inspect the original operation before any retry.";
    }

    private void SaveLegacyStaffCheckpoint(StaffingReview review, bool unknown)
    {
        var person = review.Record;
        var checkpointProfile = new Dictionary<string, object>(review.Profile);
        if (person.Managed) { checkpointProfile["name"] = StaffField("name"); checkpointProfile["email"] = StaffField("email"); }
        StaffingPendingStore.Save(StaffPendingKey(), new JavaScriptSerializer().Serialize(new {
            scope = review.Scope, kind = person.Managed ? "managed" : "account", profile = checkpointProfile,
            profileId = person.Id, userId = person.UserId, companyId = person.CompanyId, employer = person.Employer,
            workerId = person.WorkerId, admin = person.Admin, roles = review.Roles, sites = review.Sites, unknown
        }));
    }

    private static string StaffScope(Dictionary<string, object> session)
    {
        var scope = new Dictionary<string, object>();
        foreach (var key in new[] { "userId", "id", "activeMembershipId", "vendorId", "partnerId", "role", "vendorRole", "sv", "sessionVersion", "membershipRole", "iat", "requiresContextChoice", "mustChangePassword", "availableMemberships" })
            scope[key] = WorkHubApi.Get(session, key);
        return new JavaScriptSerializer().Serialize(scope);
    }

    private string StaffDraft()
    {
        return new JavaScriptSerializer().Serialize(new {
            fields = staffingFields.OrderBy(pair => pair.Key).Select(pair => new { key = pair.Key, value = pair.Value.Text }).ToArray(),
            roles = staffingRoleBoxes.Where(pair => pair.Value.IsChecked == true).Select(pair => pair.Key).OrderBy(value => value).ToArray(),
            sites = staffingSiteBoxes.Where(pair => pair.Value.IsChecked == true).Select(pair => pair.Key).OrderBy(value => value).ToArray(),
            person = staffingEdit == null ? null : new { staffingEdit.Id, staffingEdit.UserId, staffingEdit.CompanyId, staffingEdit.WorkerId, staffingEdit.Admin, staffingEdit.Tags }
        });
    }

    private bool StaffReviewCurrent(StaffingReview review)
    {
        return !closed && StaffingIsOpen && ReferenceEquals(review.Record, staffingEdit) &&
            review.Vendor == staffingVendor && review.Scope == StaffScope(desktopSession);
    }

    private async Task<bool> StaffReadback(StaffingReview review)
    {
        var person = review.Record;
        if (person.Managed)
        {
            var managed = await api.StaffingRead("vendors/" + review.Vendor + "/managed-subcontractors");
            var employer = WorkHubApi.Rows(managed, "items").FirstOrDefault(row => WorkHubApi.Text(row, "id") == person.CompanyId);
            var worker = WorkHubApi.Rows(employer, "workers").FirstOrDefault(row => WorkHubApi.Text(row, "id") == person.WorkerId);
            return worker != null && WorkHubApi.Text(worker, "role") == review.Roles[0] &&
                new HashSet<int>(review.Sites).SetEquals(StaffValues<int>(worker, "siteIds")) &&
                (!review.Profile.ContainsKey("name") || WorkHubApi.Text(worker, "name") == Convert.ToString(review.Profile["name"])) &&
                (!review.Profile.ContainsKey("email") || WorkHubApi.Text(worker, "email") == Convert.ToString(review.Profile["email"]));
        }
        var canonical = await api.StaffingRead("vendors/" + review.Vendor + "/staff-profile-actions?profileId=" + (person.AtomicId > 0 ? person.AtomicId : person.Id));
        var expectedId = person.AtomicId > 0 ? person.AtomicId : person.Id;
        if (WorkHubApi.Number(canonical, "vendorId") != review.Vendor || WorkHubApi.Number(canonical, "profileId") != expectedId) return false;
        var saved = WorkHubApi.Get(canonical, "profile") as Dictionary<string, object>;
        var savedAccess = WorkHubApi.Get(canonical, "access") as Dictionary<string, object>;
        return saved != null && savedAccess != null &&
            new[] { "firstName", "lastName", "email", "phone", "jobTitle", "photoUrl" }.All(key => WorkHubApi.Text(saved, key) == Convert.ToString(review.Profile[key])) &&
            new HashSet<string>(person.Tags).SetEquals(StaffValues<string>(saved, "roles")) &&
            true.Equals(WorkHubApi.Get(savedAccess, "isAdmin")) == person.Admin &&
            new HashSet<string>(review.Roles).SetEquals(StaffValues<string>(savedAccess, "operationalRoles")) &&
            new HashSet<int>(review.Sites).SetEquals(StaffValues<int>(savedAccess, "siteLocationIds"));
    }

    private async Task<string> SaveStaffingReview()
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        var review = staffingReview;
        staffingReview = null; // Consume before any asynchronous operation.
        if (review == null || review.Expires <= DateTime.UtcNow || !StaffReviewCurrent(review) || review.Draft != StaffDraft())
            return "There is no unchanged current staffing review. Review the draft again.";
        staffingSaving = true;
        staffingContents.IsEnabled = false;
        var person = review.Record;
        var create = person.Managed ? string.IsNullOrEmpty(person.WorkerId) : person.Id == 0;
        var creationStarted = false;
        var accessWritten = false;
        staffingConfirm.Visibility = Visibility.Collapsed;
        try
        {
            if (review.Scope != StaffScope(await api.Session()) || !StaffReviewCurrent(review))
                return staffingStatus.Text = "The account, role or active company changed. Reopen Staffing.";
            var prefix = "vendors/" + review.Vendor + "/";
            if (!person.Managed && person.Id == 0 && person.UserId > 0)
            {
                var access = await api.PeopleAccess(review.Vendor); // Recheck permission even for a new profile.
                if (!StaffReviewCurrent(review)) return "The staffing screen changed. Nothing further was saved.";
                if (review.OriginalId > 0)
                {
                    var baseline = WorkHubApi.Rows(access, "people").FirstOrDefault(row => WorkHubApi.Number(row, "vendorPeopleId") == review.OriginalId);
                    if ((baseline == null && !person.PendingAccess) || (baseline != null && (!new HashSet<string>(person.Roles).SetEquals(StaffValues<string>(baseline, "operationalRoles")) ||
                        !new HashSet<int>(person.Sites).SetEquals(StaffValues<int>(baseline, "siteLocationIds")) || true.Equals(WorkHubApi.Get(baseline, "isAdmin")) != person.Admin)))
                        return staffingStatus.Text = "The employee's role or site access changed. Refresh before saving.";
                }
            }
            if (person.Managed)
            {
                creationStarted = create;
                SaveLegacyStaffCheckpoint(review, create);
                var saved = await api.StaffingSave(prefix + "managed-subcontractors/" + Uri.EscapeDataString(person.CompanyId) + "/workers" +
                    (create ? "" : "/" + Uri.EscapeDataString(person.WorkerId)), review.Profile, create ? HttpMethod.Post : new HttpMethod("PATCH"));
                if (create)
                {
                    person.WorkerId = WorkHubApi.Text(saved, "id");
                    if (person.WorkerId.Length == 0) { person.CreationUnknown = true; return staffingStatus.Text = "No saved contractor ID was returned. Refresh the roster before trying again."; }
                    review.ProfileSaved = true;
                    SaveLegacyStaffCheckpoint(review, false);
                }
            }
            else
            {
                if (person.Id == 0 && person.UserId > 0)
                {
                    creationStarted = true;
                    SaveLegacyStaffCheckpoint(review, true);
                    var linked = await api.StaffingSave(prefix + "staff-profile-from-account/" + person.UserId, review.Profile, HttpMethod.Post);
                    person.Id = WorkHubApi.Number(linked, "id");
                    if (person.Id <= 0) { person.CreationUnknown = true; return "Existing-account profile linking was not confirmed. Refresh the roster."; }
                    review.ProfileSaved = true;
                    person.PendingAccess = true;
                    SaveLegacyStaffCheckpoint(review, false);
                    await api.StaffingSave(prefix + "people/" + person.Id + "/access", new { operationalRoles = review.Roles, siteLocationIds = review.Sites }, HttpMethod.Put);
                    accessWritten = true;
                }
                else
                {
                    if (person.PendingBody != null && (person.PendingDraft != review.Draft || person.PendingScope != review.Scope))
                        return "An earlier staff save is unresolved. Restore its exact reviewed draft before retrying.";
                    if (person.PendingBody == null)
                    {
                        var profile = new Dictionary<string, object>(review.Profile);
                        profile.Remove("vendorRole");
                        person.PendingBody = new Dictionary<string, object> { { "operationId", Guid.NewGuid().ToString() }, { "profileId", person.Id > 0 ? (object)person.Id : null },
                            { "expectedFingerprint", WorkHubApi.Text(review.Baseline, "fingerprint") }, { "profile", profile }, { "access", new { operationalRoles = review.Roles, siteLocationIds = review.Sites } } };
                        person.PendingDraft = review.Draft; person.PendingScope = review.Scope;
                    }
                    StaffingPendingStore.Save(StaffPendingKey(), new JavaScriptSerializer().Serialize(new { scope = person.PendingScope, draft = person.PendingDraft, body = person.PendingBody }));
                    var receipt = await api.StaffingRead(prefix + "staff-profile-actions?operationId=" + WorkHubApi.Text(person.PendingBody, "operationId"));
                    Dictionary<string, object> result;
                    if (WorkHubApi.Text(receipt, "status") == "committed") result = WorkHubApi.Get(receipt, "result") as Dictionary<string, object>;
                    else result = await api.StaffingSave(prefix + "staff-profile-actions", person.PendingBody, HttpMethod.Post);
                    var savedId = WorkHubApi.Number(result, "profileId");
                    if (WorkHubApi.Text(result, "status") != "committed" || savedId <= 0 || (person.Id > 0 && person.Id != savedId))
                        return "The atomic staff save is not confirmed. Retry checks the same original operation.";
                    person.AtomicId = savedId; review.SavedId = savedId; review.ProfileSaved = true;
                    accessWritten = true;
                }
            }
            if (!StaffReviewCurrent(review) || !await StaffReadback(review) || review.Scope != StaffScope(await api.Session()) || !StaffReviewCurrent(review))
                return staffingStatus.Text = "The saved profile and access could not be verified against the reviewed changes. Review and retry; the saved ID is retained.";
            StaffingPendingStore.Clear(StaffPendingKey());
            if (person.AtomicId > 0) person.Id = person.AtomicId;
            person.Roles = review.Roles; person.Sites = review.Sites; person.PendingBody = null;
            staffingSaving = false;
            await OpenStaffing();
            return staffingStatus.Text = person.Managed ? "Contract employee saved and verified." : "Employee profile and access saved and verified. No invitation was sent.";
        }
        catch (WorkHubRequestException error)
        {
            if (creationStarted && !review.ProfileSaved) person.CreationUnknown = true;
            if (error.Code == "staff_profile.stale_review_read_again") { StaffingPendingStore.Clear(StaffPendingKey()); person.PendingBody = null; return staffingStatus.Text = "The canonical staff record changed. No changes were saved. Review again."; }
            if (error.Status == HttpStatusCode.Unauthorized) throw;
            return staffingStatus.Text = review.ProfileSaved ? "Profile saved; access or readback was not confirmed. Review again; retry uses the same profile." :
                person.PendingBody != null ? "Atomic staff save not confirmed. Review and retry the same original operation." : person.CreationUnknown ? "Creation result is unknown. Refresh the roster before creating again." : "VNDRLY did not accept the staffing changes. Review again before retrying.";
        }
        catch (Exception error)
        {
            if (!(error is TaskCanceledException) && !(error is HttpRequestException)) throw;
            if (creationStarted && !review.ProfileSaved) person.CreationUnknown = true;
            return staffingStatus.Text = review.ProfileSaved ? "Profile saved; the remaining result is unknown. Review again; retry uses the same profile." :
                "The save result is unknown. Refresh the roster before creating again.";
        }
        finally
        {
            if (accessWritten) { person.PendingAccess = false; person.Roles = review.Roles; person.Sites = review.Sites; }
            staffingSaving = false;
            staffingContents.IsEnabled = true;
        }
    }

    private object StaffingVoiceContext()
    {
        if (!StaffingIsOpen) return null;
        return new { profile = staffingEdit == null ? null : staffingEdit.Name,
            editing = staffingEdit != null, pendingReview = staffingReview != null,
            savedEmployers = staffingEmployers.Values.ToArray() };
    }

    private async Task<string> ExecuteStaffingIntent(AskVNavigationIntent intent)
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        switch (intent.Action)
        {
            case "staffing close":
                if (!StaffingIsOpen) return "There’s no Staffing card open.";
                CloseStaffing();
                return "Staffing closed. Returned to " + deskTitle.Text + ".";
            case "staffing cancel":
                if (!StaffingIsOpen) return "There’s no staffing edit open.";
                ShowStaffingRoster();
                return "Returned to the Staffing roster.";
            case "staffing review": return await PrepareStaffingReview();
            case "staffing confirm": return await SaveStaffingReview();
            case "staffing edit fields": return UpdateStaffingField(intent.Target, intent.Choice);
        }
        if (intent.Action == "staffing open" && intent.Target.Length > 0)
        {
            var requestedCompany = GateWords(intent.Target);
            var activeCompany = GateWords(companyName.Text);
            if (requestedCompany != activeCompany && !activeCompany.StartsWith(requestedCompany + " ", StringComparison.Ordinal))
                return "The active company is " + companyName.Text + ". Select the requested company before opening its staffing roster.";
        }
        if (!StaffingIsOpen || intent.Action == "staffing open")
        {
            if (StaffingIsOpen && staffingEdit != null && intent.Action == "staffing open")
            {
                ShowStaffingRoster();
                return "Returned to the Staffing roster.";
            }
            var result = await OpenStaffing();
            if (intent.Action == "staffing open" && intent.Target.Length > 0)
        {
            var requestedCompany = GateWords(intent.Target);
            var activeCompany = GateWords(companyName.Text);
            if (requestedCompany != activeCompany && !activeCompany.StartsWith(requestedCompany + " ", StringComparison.Ordinal))
                return "The active company is " + companyName.Text + ". Select the requested company before opening its staffing roster.";
        }
        if (!StaffingIsOpen || intent.Action == "staffing open") return result;
        }
        if (intent.Action == "staffing add") return StartEmployee(intent.Target);
        var target = GateWords(intent.Target ?? "");
        if (target.Length == 0)
            return intent.Action == "staffing contractor" ? "Which subcontractor company?" : "Whose profile would you like to open?";
        if (intent.Action == "staffing contractor")
        {
            var matches = staffingEmployers.Where(pair => GateWords(pair.Value) == target).ToArray();
            if (matches.Length != 1) return "Which subcontractor company? " + string.Join(", ", staffingEmployers.Values);
            return StartContractor(matches[0].Key);
        }
        var profiles = staffingPeople.Where(person => GateWords(person.Name) == target ||
            (person.Email != null && GateWords(person.Email) == target)).ToArray();
        if (profiles.Length == 0) profiles = staffingPeople.Where(person => GateWords(person.Name).Contains(target)).ToArray();
        return profiles.Length == 1 ? await LoadStaffProfile(profiles[0]) : "Choose one employee from the Staffing roster.";
    }

    private string UpdateStaffingField(string target, string choice)
    {
        if (staffingSaving) return "A staffing save is still in progress.";
        if (staffingEdit == null || staffingConfirm == null) return "Open an editable staffing profile first.";
        var field = GateWords(target ?? "");
        if (string.IsNullOrWhiteSpace(choice)) return "What value should I enter?";
        TextBox input;
        if (staffingFields.TryGetValue(field, out input) && !input.IsReadOnly)
        {
            if (choice.Length > input.MaxLength) return "That value is too long for " + field + ".";
            input.Text = choice;

            return "Updated " + field + " in the staffing draft.";
        }
        if (field == "role")
        {
            var name = GateWords(choice);
            var matches = staffingRoleBoxes.Where(pair => GateWords(StaffRoleName(pair.Key)) == name).ToArray();
            if (matches.Length != 1) return "Which operational role should I select?";
            if (staffingEdit.Managed)
                foreach (var check in staffingRoleBoxes.Values) check.IsChecked = false;
            matches[0].Value.IsChecked = true;
            InvalidateStaffingReview();
            return "Selected " + StaffRoleName(matches[0].Key) + " in the staffing draft.";
        }
        if (field == "site" || field == "remove site")
        {
            var names = staffingEdit.Managed ? contractorSites : staffingSites;
            var key = GateWords(choice);
            var matches = staffingSiteBoxes.Keys.Where(id => GateWords(names[id]) == key).ToArray();
            if (matches.Length == 0) matches = staffingSiteBoxes.Keys.Where(id => GateWords(names[id]).Contains(key)).ToArray();
            if (matches.Length != 1) return "Which authorized site should I use?";
            staffingSiteBoxes[matches[0]].IsChecked = field == "site";
            InvalidateStaffingReview();
            return "Updated site access for " + names[matches[0]] + " in the staffing draft.";
        }
        return "That field isn’t editable on this profile.";
    }
}


