import { describe, expect, it } from 'vitest';
import { expandDeviceStaff } from './device-staff';

describe('authorized device roster', () => {
  it('separates reports for one account and never copies the account fix into a missing device', () => {
    const fix = {latitude:35,longitude:-97,capturedAt:'2026-12-04T12:00:00Z'};
    const result = expandDeviceStaff([{userId:1,name:'John',location:fix,motion:{state:'moving'},deviceLocations:[
      {deviceId:'phone',deviceName:'iPhone',location:fix,fresh:true,locationReason:'current'},
      {deviceId:'tablet',deviceName:'iPad',location:null,lastKnownLocation:fix,fresh:false,locationReason:'stale'},
      {deviceId:'empty',deviceName:'Other',location:null,fresh:false,locationReason:'no_report'},
    ]}]);
    expect(result).toHaveLength(3);
    expect(result.map(row=>row.name)).toEqual(['John · iPhone','John · iPad','John · Other']);
    expect(result[1].location).toBeNull();
    expect(result[2].lastKnownLocation).toBeUndefined();
    expect(result[0].motion).toBeNull();
    expect(result[0].location).toEqual(result[1].lastKnownLocation);
    expect(result[0].markerOffset).not.toEqual(result[1].markerOffset);
  });
});
