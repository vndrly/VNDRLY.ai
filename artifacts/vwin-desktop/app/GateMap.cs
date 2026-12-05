using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Windows;

internal sealed class GateStation
{
    public Guid Id { get; private set; }
    public int SiteId { get; private set; }
    public string SiteName { get; private set; }
    public string Name { get; private set; }
    public string Label { get; private set; }
    public Point? Position { get; private set; }
    public string LocationSource { get; private set; }

    public static List<GateStation> FromResponse(Dictionary<string, object> response)
    {
        if (!(WorkHubApi.Get(response, "gates") is System.Collections.IList))
            throw new InvalidOperationException("VNDRLY did not return Gate Map records.");
        return WorkHubApi.Rows(response, "gates").Select(row =>
        {
            var gate = ReadPosition(row, "latitude", "longitude");
            var site = ReadPosition(row, "siteLatitude", "siteLongitude");
            var name = WorkHubApi.Text(row, "name");
            var siteName = WorkHubApi.Text(row, "siteName");
            Guid id;
            Guid.TryParse(WorkHubApi.Text(row, "id"), out id);
            return new GateStation
            {
                Id = id, SiteId = WorkHubApi.Number(row, "siteId"), SiteName = siteName, Name = name,
                Label = string.IsNullOrWhiteSpace(siteName) ? name : siteName + " · " + name,
                Position = gate ?? site,
                LocationSource = gate.HasValue ? "Gate location" : site.HasValue ? "Site location" : "No saved coordinates"
            };
        }).OrderBy(station => station.Label).ToList();
    }

    public static bool IsRequest(string text)
    {
        return Regex.IsMatch(text,
            @"^\s*(?:hey (?:ask\s*v|v)[, ]+)?(?:(?:can|could|would) you )?(?:please )?(?:(?:show|open|display|view)(?: me)? |(?:pull|bring) up |(?:go(?: to)?|take me to|switch to) )?(?:the |my )?gate(?:\s*map)?(?: please)?\s*[.!?]*\s*$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    internal static Point? ReadPosition(Dictionary<string, object> row, string latitude = "latitude", string longitude = "longitude")
    {
        double lat, lon;
        if (!TryCoordinate(WorkHubApi.Get(row, latitude), out lat) ||
            !TryCoordinate(WorkHubApi.Get(row, longitude), out lon) ||
            !(Math.Abs(lat) <= 85.0511 && Math.Abs(lon) <= 180))
            return null;
        return new Point(lon, lat);
    }

    private static bool TryCoordinate(object value, out double coordinate)
    {
        return double.TryParse(Convert.ToString(value, CultureInfo.InvariantCulture), NumberStyles.Float,
                               CultureInfo.InvariantCulture, out coordinate);
    }
}

internal sealed class GateMapCamera
{
    private Point center;
    private double zoom;
    private double width;
    private double height;

    public GateMapCamera(IEnumerable<Point> positions, Size viewport)
    {
        Resize(viewport);
        var points = positions.Select(Project).ToArray();
        var minX = points.Min(point => point.X);
        var maxX = points.Max(point => point.X);
        var minY = points.Min(point => point.Y);
        var maxY = points.Max(point => point.Y);
        center = new Point((minX + maxX) / 2, (minY + maxY) / 2);
        var scale = Math.Min(width * .82 / Math.Max(1e-10, maxX - minX), height * .76 / Math.Max(1e-10, maxY - minY));
        zoom = Math.Max(0, Math.Min(15, Math.Floor(100 * Math.Log(scale / 512, 2)) / 100));
    }

    public string Request
    {
        get
        {
            var lon = center.X * 360 - 180;
            var lat = Math.Max(-85.0511, Math.Min(85.0511, Math.Atan(Math.Sinh(Math.PI * (1 - 2 * center.Y))) * 180 / Math.PI));
            var ratio = Math.Min(1, 1280 / Math.Max(width, height));
            var imageWidth = Math.Max(1, (int)Math.Round(width * ratio));
            var imageHeight = Math.Max(1, (int)Math.Round(height * ratio));
            var imageZoom = Math.Max(0, zoom + Math.Log(ratio, 2));
            return string.Format(CultureInfo.InvariantCulture, "{0:F6},{1:F6},{2:F2},0,0/{3}x{4}@2x",
                                 lon, lat, imageZoom, imageWidth, imageHeight);
        }
    }

    public Point DrawPoint(Point position)
    {
        var point = Project(position);
        var scale = 512 * Math.Pow(2, zoom);
        return new Point(width / 2 + (point.X - center.X) * scale, height / 2 + (point.Y - center.Y) * scale);
    }

    public double Scale { get { return 512 * Math.Pow(2, zoom); } }

    public GateMapCamera Copy() { return (GateMapCamera)MemberwiseClone(); }
    public Point CenterPoint { get { return new Point(width / 2, height / 2); } }
    public Size Viewport { get { return new Size(width, height); } }

    public void Resize(Size viewport)
    {
        width = viewport.Width >= 1 ? viewport.Width : 640;
        height = viewport.Height >= 1 ? viewport.Height : 400;
    }

    public void Pan(double x, double y)
    {
        var scale = 512 * Math.Pow(2, zoom);
        center.X = Math.Max(0, Math.Min(1, center.X - x / scale));
        center.Y = Math.Max(0, Math.Min(1, center.Y - y / scale));
    }

    public void Zoom(double amount, Point anchor)
    {
        var before = 512 * Math.Pow(2, zoom);
        zoom = Math.Max(1, Math.Min(19, zoom + amount));
        var after = 512 * Math.Pow(2, zoom);
        center.X = Math.Max(0, Math.Min(1, center.X + (anchor.X - width / 2) * (1 / before - 1 / after)));
        center.Y = Math.Max(0, Math.Min(1, center.Y + (anchor.Y - height / 2) * (1 / before - 1 / after)));
    }

    public void Focus(Point position)
    {
        center = Project(position);
        zoom = 15;
    }

    private static Point Project(Point position)
    {
        var latitude = position.Y * Math.PI / 180;
        return new Point((position.X + 180) / 360,
                         (1 - Math.Log(Math.Tan(latitude) + 1 / Math.Cos(latitude)) / Math.PI) / 2);
    }
}
