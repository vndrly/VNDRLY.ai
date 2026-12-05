import {describe,expect,it} from 'vitest';
import {classifyGateIntent} from './gate-intent';
const station='44c6bfee-e3a1-4a49-a1f0-b3ff58ffb82c';
const classify=(utterance:string,args:Record<string,unknown>)=>classifyGateIntent({utterance,toolName:'confirm_visitor_check_out',toolArguments:args}).authorization;
describe('Gate station UUID and visitor target authorization',()=>{
 it('does not interpret a station UUID as an additional vehicle plate',()=>{
  expect(classify(`Check Synthetic Orchid out of East Gate, station ${station}.`,{visitId:900995,firstName:'Synthetic',lastName:'Orchid',gateStationId:station})).toBe('submit');
 });
 it('does not use a station UUID alone as a visitor target',()=>{
  expect(classify(`Check out the visitor at station ${station}.`,{visitId:900995,gateStationId:station})).toBe('clarify');
 });
 it('preserves exact actual plate matching beside station UUIDs',()=>{
  const phrase=`Check out plate ABC123 at station ${station}.`;
  expect(classify(phrase,{visitId:900995,vehiclePlate:'ABC123',gateStationId:station})).toBe('submit');
  expect(classify(phrase,{visitId:900995,vehiclePlate:'XYZ999',gateStationId:station})).toBe('clarify');
  expect(classify(`At station ${station}, check out plate ABC123.`,{visitId:900995,vehiclePlate:'ABC123',gateStationId:station})).toBe('submit');
 });
 it('requires an explicitly named station UUID to match the resolved station',()=>{
  const phrase=`Check Synthetic Orchid out at station ${station}.`;
  expect(classify(phrase,{visitId:900995,firstName:'Synthetic',lastName:'Orchid',gateStationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})).toBe('clarify');
  expect(classify(phrase,{visitId:900995,firstName:'Synthetic',lastName:'Orchid'})).toBe('clarify');
  expect(classifyGateIntent({utterance:`Complete check-out for plate ABC123 at station ${station}.`,toolName:'confirm_visitor_check_out',toolArguments:{visitId:900995,vehiclePlate:'ABC123',gateStationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}}).authorization).toBe('clarify');
 });
 it('preserves exact names and cancellation safeguards beside station UUIDs',()=>{
  expect(classify(`Check Synthetic Orchid out at station ${station}.`,{visitId:900995,firstName:'Someone',lastName:'Else',gateStationId:station})).toBe('clarify');
  expect(classify(`Do not check Synthetic Orchid out at station ${station}.`,{visitId:900995,firstName:'Synthetic',lastName:'Orchid',gateStationId:station})).toBe('cancel');
 });
});
