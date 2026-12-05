type DeviceFix = { latitude:number; longitude:number; capturedAt:string; accuracy?:number };
export type StaffDeviceLocation = {deviceId:string;deviceName:string;location:DeviceFix|null;lastKnownLocation?:DeviceFix|null;fresh:boolean;locationReason:string};
/** Expand only server-authorized reports. Account motion cannot be attributed to a device. */
export function expandDeviceStaff<T extends {userId:number;name:string;deviceLocations?:StaffDeviceLocation[]}>(staff:T[]): (T & {deviceId?:string;lastKnownLocation?:DeviceFix|null;markerOffset?:[number,number]})[] {
  return staff.flatMap(person => person.deviceLocations?.length ? person.deviceLocations.map((device,index,devices) => ({
    ...person,...device,name:`${person.name} · ${device.deviceName}`,lastKnownLocation:device.lastKnownLocation,
    motion:null,drives:[],demonstration:false,lastKnown:false,deviceLocations:undefined,
    markerOffset: devices.length>1 ? [0,(index-(devices.length-1)/2)*42] as [number,number] : undefined,
  })) : [person]);
}
export const deviceStaffPointId = (person:{userId:number;deviceId?:string}) => `staff:${person.userId}${person.deviceId ? ':device:'+encodeURIComponent(person.deviceId) : ''}`;

