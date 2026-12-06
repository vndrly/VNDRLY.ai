import { callTranscriptDecision, type CallTranscriptPolicy } from './call-transcript-policy';
/** Company authorization is separate from a person's consent record. */
export function meetingCompanyPolicyAuthorization(input: {
 ownerOrgType:string; ownerOrgId:number; actorOrgId:number|null|undefined; actorUserId:number;
 participantIds:number[]; currentMemberIds:number[]; policy:CallTranscriptPolicy|null;
}) {
 const authorized = input.ownerOrgType === 'vendor' && input.actorOrgId === input.ownerOrgId
  && input.participantIds.length > 0 && input.participantIds.includes(input.actorUserId)
  && input.participantIds.every(id=>input.currentMemberIds.includes(id))
  && callTranscriptDecision({vendorId:input.actorOrgId!,ownerVendorId:input.ownerOrgId,actorUserId:input.actorUserId,
   callerUserId:input.actorUserId,recipientUserId:input.actorUserId,memberIds:input.currentMemberIds,admin:false,active:true,policy:input.policy},'capture');
 return authorized ? { authorized:true as const,source:'company_policy' as const,policyVersion:input.policy!.version,verifiedByUserId:input.policy!.verifiedByUserId,effectiveAt:input.policy!.effectiveAt }
  : {authorized:false as const,source:'individual_consent' as const};
}
