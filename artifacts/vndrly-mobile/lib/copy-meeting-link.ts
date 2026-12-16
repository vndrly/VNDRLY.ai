import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
export async function copyMeetingLink(occurrenceId:string){
 const origin=Platform.OS==='web'?window.location.origin:'https://vndrly.ai',url=origin+'/work-hub/meeting/'+encodeURIComponent(occurrenceId);
 if(Platform.OS==='web'){await navigator.clipboard.writeText(url);return;}
 const native=requireOptionalNativeModule<{copyMeetingLink:(url:string)=>Promise<void>}>('WorkHubMeeting');
 if(!native?.copyMeetingLink)throw Error('Could not copy meeting link');
 await native.copyMeetingLink(url);
}
