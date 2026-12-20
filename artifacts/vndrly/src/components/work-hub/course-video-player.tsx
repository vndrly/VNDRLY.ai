import TrackedCourseVideo from "./tracked-course-video";
import {useQueryClient} from "@tanstack/react-query";
import {commandEnvelope,workHubRequest} from "@/lib/work-hub-client";
import {type VideoProgress} from "@workspace/api-zod/video-progress";
import {useRepository,type RepositoryRecord} from "./repository-client";

export default function CourseVideoPlayer({augmentation,part}:{augmentation:RepositoryRecord;part:any}){
 const repo=useRepository(),cache=useQueryClient();
 const remote=repo.data?.videoProgress?.find(row=>row.data.augmentationId===augmentation.id&&row.data.requirementId===part.id&&row.data.revision===part.revision&&row.data.userId===repo.user?.userId)?.data.progress as VideoProgress|undefined;
 return <TrackedCourseVideo augmentation={augmentation} part={part} owner={repo.owner} userId={repo.user?.userId} remote={remote} onComplete={()=>{void cache.invalidateQueries({queryKey:["training-progress"]});}} saveProgress={async input=>{
  const response=await workHubRequest<{resource:RepositoryRecord}>("/repository/video-progress",{method:"POST",keepalive:true,body:JSON.stringify(commandEnvelope(repo.owner!,{augmentationId:augmentation.id,requirementId:part.id,revision:part.revision,...input}))});
  return response.resource.data.progress as VideoProgress;
 }}/>;
}
