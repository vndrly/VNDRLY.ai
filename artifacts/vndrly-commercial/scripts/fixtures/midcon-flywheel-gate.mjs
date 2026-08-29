export const DEMO_CONTEXT = Object.freeze({
  vendor: { name: "Mid Consolutions", primaryColor: "#275F7A" },
  partner: { name: "Flywheel Energy", primaryColor: "#28769B" },
  site: {
    name: "Flywheel Energy Spur",
    siteCode: "SITE-B40D77D2",
    latitude: 31.9973,
    longitude: -102.0779,
    siteRadiusMeters: 500,
  },
  visitor: {
    firstName: "Jordan",
    lastName: "Reed",
    company: "Red Mesa Services",
    plateState: "TX",
    vehiclePlate: "8LX231",
    hostName: "Casey Morgan",
    purpose: "Compressor inspection",
  },
});

const IDS = Object.freeze({ vendor: 4101, partner: 5201, site: 6301, visitor: 7401 });
const CHECKED_IN_AT = "2026-08-28T14:15:00.000Z";
const CHECKED_OUT_AT = "2026-08-28T12:10:00.000Z";

const fixtureUser = (persona) => ({
  userId: persona === "office" ? 8102 : 8101,
  role: "vendor",
  displayName: persona === "office" ? "Morgan Ellis" : "Riley Hart",
  vendorId: IDS.vendor,
  vendorPeopleId: persona === "office" ? 9102 : 9101,
  vendorRole: persona === "office" ? "office" : "gatekeeper",
  partnerId: null,
  preferredLanguage: "en",
  activeMembershipId: persona === "office" ? 101 : 100,
  availableMemberships: [],
  requiresContextChoice: false,
  mustChangePassword: false,
});

const vendor = {
  id: IDS.vendor,
  name: DEMO_CONTEXT.vendor.name,
  contactName: "Morgan Ellis",
  contactEmail: "operations@midconsolutions.demo",
  contactPhone: null,
  physicalAddress: "100 Field Road, Odessa, TX",
  billingAddress: null,
  stateTaxId: null,
  federalTaxId: null,
  businessPhone: null,
  hoursOfOperation: null,
  blurb: null,
  logoUrl: null,
  logoSquareUrl: null,
  brandPrimaryColor: DEMO_CONTEXT.vendor.primaryColor,
  brandAccentColor: DEMO_CONTEXT.vendor.primaryColor,
  accountingFailureNotificationsEnabled: false,
  accountingReconciliationNotificationsEnabled: false,
  accountingReconciliationDigestCadence: "weekly_recap",
  createdAt: CHECKED_IN_AT,
};

const site = {
  id: IDS.site,
  name: DEMO_CONTEXT.site.name,
  address: "4800 Spur Road, Midland, TX 79701",
  latitude: DEMO_CONTEXT.site.latitude,
  longitude: DEMO_CONTEXT.site.longitude,
  siteRadiusMeters: DEMO_CONTEXT.site.siteRadiusMeters,
  siteCode: DEMO_CONTEXT.site.siteCode,
};

const liveVisit = {
  id: IDS.visitor,
  firstName: DEMO_CONTEXT.visitor.firstName,
  lastName: DEMO_CONTEXT.visitor.lastName,
  company: DEMO_CONTEXT.visitor.company,
  phone: null,
  email: null,
  vehiclePlate: `${DEMO_CONTEXT.visitor.plateState} • ${DEMO_CONTEXT.visitor.vehiclePlate}`,
  platePhotoUrl: null,
  vehiclePhotoUrl: null,
  purpose: DEMO_CONTEXT.visitor.purpose,
  expectedDurationMinutes: 120,
  hostType: "partner",
  hostPartnerId: IDS.partner,
  hostVendorId: null,
  hostName: DEMO_CONTEXT.visitor.hostName,
  hostPartnerName: DEMO_CONTEXT.visitor.hostName,
  hostVendorName: null,
  siteLocationId: IDS.site,
  siteName: DEMO_CONTEXT.site.name,
  siteCode: DEMO_CONTEXT.site.siteCode,
  checkInTime: CHECKED_IN_AT,
  checkOutTime: null,
  autoCheckedOut: false,
  checkInLatitude: site.latitude,
  checkInLongitude: site.longitude,
};

const completedVisit = {
  ...liveVisit,
  id: IDS.visitor + 1,
  firstName: "Avery",
  lastName: "Cole",
  company: "High Plains Electric",
  vehiclePlate: "TX • 4QP782",
  purpose: "Electrical walkdown",
  checkInTime: "2026-08-28T09:25:00.000Z",
  checkOutTime: CHECKED_OUT_AT,
};

const activitySeeds = [
  ["Jordan", "Reed", "Red Mesa Services", "TX • 8LX231", "Compressor inspection"],
  ["Avery", "Cole", "High Plains Electric", "OK • JKR614", "Electrical walkdown"],
  ["Taylor", "Brooks", "Blue Mesa Hauling", "NM • 7PG402", "Water delivery"],
  ["Cameron", "Lane", "Prairie Valve Co.", "KS • 382NQF", "Valve service"],
  ["Quinn", "Hayes", "Gulf Safety Supply", "LA • Z518742", "Safety equipment"],
  ["Parker", "Dunn", "Frontier Instrument", "CO • BQH913", "Meter calibration"],
  ["Morgan", "Blake", "Crosswind Transport", "CA • 9RZK214", "Material delivery"],
  ["Riley", "Stone", "Atlantic Pump Service", "FL • KDM7P", "Pump inspection"],
  ["Sawyer", "Grant", "Lone Star Welding", "AZ • CNA4821", "Welding support"],
  ["Reese", "Dalton", "Heartland Controls", "IL • 48173TX", "Controls startup"],
  ["Emerson", "Frost", "Coastal Crane Group", "WA • C51293V", "Lift planning"],
  ["Dakota", "Shaw", "Eastern Line Services", "NY • KFW8214", "Line locating"],
];

export const DEMO_VEHICLE_ACTIVITY = Object.freeze(activitySeeds.map((seed, index) => {
  const checkedIn = new Date(Date.parse(CHECKED_IN_AT) - index * 19 * 60_000).toISOString();
  const isLive = index < 6;
  return {
    ...liveVisit,
    id: IDS.visitor + index,
    firstName: seed[0],
    lastName: seed[1],
    company: seed[2],
    vehiclePlate: seed[3],
    purpose: seed[4],
    checkInTime: checkedIn,
    checkOutTime: isLive ? null : new Date(Date.parse(checkedIn) + (55 + index * 4) * 60_000).toISOString(),
  };
}));

function json(route, payload, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify(payload),
  });
}

function assertInsideFixtureGeofence(payload) {
  const latitude = Number(payload?.latitude);
  const longitude = Number(payload?.longitude);
  const latMeters = (latitude - site.latitude) * 111_320;
  const lonMeters = (longitude - site.longitude) * 111_320 * Math.cos(site.latitude * Math.PI / 180);
  const distanceMeters = Math.hypot(latMeters, lonMeters);
  if (!Number.isFinite(distanceMeters) || distanceMeters > site.siteRadiusMeters) {
    throw new Error(`controlled check-in must be inside the fixture geofence; received ${distanceMeters}m`);
  }
}

/**
 * Installs a fully synthetic Gate API. The browser never contacts a data
 * service: every `/api/` response is fulfilled in this handler.
 */
export async function installMidconFlywheelGateRoutes(page, { persona = "gatekeeper" } = {}) {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();

    if (pathname === "/api/auth/me") return json(route, fixtureUser(persona));
    if (pathname === `/api/vendors/${IDS.vendor}`) return json(route, vendor);
    if (pathname === `/api/vendors/${IDS.vendor}/ratings`) return json(route, { items: [] });
    if (pathname === "/api/field/me") {
      return json(route, { vendorName: DEMO_CONTEXT.vendor.name, firstName: "Riley", lastName: "Hart" });
    }
    if (pathname === "/api/visits/gate/assigned-sites") {
      const assigned = { ...site, assignmentId: 9501 };
      return json(route, { sites: [assigned], defaultSite: assigned });
    }
    if (pathname === `/api/visits/site-context/${DEMO_CONTEXT.site.siteCode}`) {
      return json(route, {
        site,
        partner: {
          id: IDS.partner,
          name: DEMO_CONTEXT.partner.name,
          logoUrl: null,
          logoSquareUrl: null,
          brandPrimaryColor: DEMO_CONTEXT.partner.primaryColor,
          brandAccentColor: DEMO_CONTEXT.partner.primaryColor,
        },
        vendors: [{ id: IDS.vendor, name: DEMO_CONTEXT.vendor.name }],
      });
    }
    if (pathname === "/api/visits/gate/ops") {
      return json(route, {
        enabled: true,
        visits: DEMO_VEHICLE_ACTIVITY,
        staff: [{ employeeId: 9101, userId: 8101, firstName: "Riley", lastName: "Hart", vendorName: DEMO_CONTEXT.vendor.name }],
        recordedVisits: DEMO_VEHICLE_ACTIVITY.map((visit) => ({ recordedByUserId: 8101, checkInTime: visit.checkInTime, checkOutTime: visit.checkOutTime })),
        checkIns: [{ employeeId: 9101, checkInAt: "2026-08-28T08:00:00.000Z", checkOutAt: null }],
      });
    }
    if (pathname === "/api/visits/gate/enabled") return json(route, { enabled: true });
    if (pathname === "/api/visits/gate/read-plate" && method === "POST") {
      return json(route, { plate: DEMO_CONTEXT.visitor.vehiclePlate });
    }
    if (pathname === "/api/visits/gate/check-in" && method === "POST") {
      assertInsideFixtureGeofence(request.postDataJSON());
      await json(route, liveVisit);
      await page.evaluate((visit) => {
        window.__emitHealthyGateEvent?.("visit.checked_in", { type: "visit.checked_in", visit });
      }, liveVisit);
      return;
    }
    if (/^\/api\/visits\/gate\/\d+\/check-out$/.test(pathname) && method === "POST") {
      return json(route, { ...liveVisit, checkOutTime: CHECKED_OUT_AT });
    }
    if (pathname === "/api/visits/events") {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: 'event: visit.hello\ndata: {"gap":false}\n\n',
      });
    }
    if (pathname === "/api/visits" && method === "GET") return json(route, DEMO_VEHICLE_ACTIVITY);
    if (pathname === "/api/storage/uploads/request-url" && method === "POST") {
      return json(route, { uploadURL: "/api/capture-fixture-upload/plate", objectPath: "/objects/demo/gate-plate.png" });
    }
    if (pathname === "/api/capture-fixture-upload/plate" && method === "PUT") return json(route, {});
    if (pathname === "/api/storage/uploads/finalize" && method === "POST") return json(route, {});
    if (pathname === "/api/storage/uploads" && method === "DELETE") return json(route, {});
    if (pathname === "/api/notifications") return json(route, { items: [], unreadCount: 0 });
    if (pathname === "/api/public/platform-brand") {
      return json(route, { name: "VNDRLY.ai", brandPrimaryColor: "#e6ac00", brandAccentColor: "#616161", logoUrl: null, logoSquareUrl: null });
    }

    return json(route, {});
  });
}

/** Keeps the browser-side EventSource open for the synthetic Gate stream. */
export async function installHealthyGateEventSource(page) {
  await page.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    const healthySources = new Set();
    window.__emitHealthyGateEvent = (type, payload) => {
      for (const source of healthySources) {
        source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(payload) }));
      }
    };
    function HealthyGateEventSource(url, options) {
      const resolved = new URL(String(url), window.location.href);
      if (resolved.pathname !== "/api/visits/events") return new NativeEventSource(url, options);

      const source = new EventTarget();
      source.url = resolved.href;
      source.withCredentials = Boolean(options?.withCredentials);
      source.readyState = 0;
      source.close = () => {
        source.readyState = 2;
        healthySources.delete(source);
      };
      healthySources.add(source);
      queueMicrotask(() => {
        if (source.readyState === 2) return;
        source.readyState = 1;
        const event = new Event("open");
        source.dispatchEvent(event);
        source.onopen?.(event);
      });
      return source;
    }
    HealthyGateEventSource.CONNECTING = 0;
    HealthyGateEventSource.OPEN = 1;
    HealthyGateEventSource.CLOSED = 2;
    window.EventSource = HealthyGateEventSource;
  });
}
