import { describe, expect, it } from 'vitest';
import { meetingCompanyPolicyAuthorization } from './meeting-company-policy';
const policy = { enabled:true,version:2,verifiedByUserId:3,effectiveAt:'2026-01-01T00:00:00Z' };
const base = { ownerOrgType:'vendor', ownerOrgId:7, actorOrgId:7, actorUserId:1, participantIds:[1,2], currentMemberIds:[1,2], policy };
describe('company meeting transcription authorization',()=>{
 it('authorizes internal employees without individual consent and preserves administrator evidence',()=>expect(meetingCompanyPolicyAuthorization(base)).toEqual({authorized:true,source:'company_policy',policyVersion:2,verifiedByUserId:3,effectiveAt:policy.effectiveAt}));
 it('rejects guests cross company identities and nonparticipants',()=>{
  for(const input of [{currentMemberIds:[1]},{actorOrgId:8},{actorUserId:9},{ownerOrgType:'partner'},{participantIds:[1,2,9]}]) expect(meetingCompanyPolicyAuthorization({...base,...input}).authorized).toBe(false);
 });
 it('rechecks disabled malformed and future policy instead of caching prior acceptance',()=>{
  for(const change of [{enabled:false},{version:0},{verifiedByUserId:0},{effectiveAt:'2999-01-01T00:00:00Z'}]) expect(meetingCompanyPolicyAuthorization({...base,policy:{...policy,...change}}).authorized).toBe(false);
  expect(meetingCompanyPolicyAuthorization({...base,policy:null}).authorized).toBe(false);
 });
});
