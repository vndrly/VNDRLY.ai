import {GraduationCap} from "lucide-react";
import {VndrlyUWordmark} from "./vndrly-u-wordmark";
import {CertificationProgress,TrainingCompletionTotal} from "./repository-certifications";
import {WorkspacePanel as HomeCard} from "./workspace-panel";

export default function TrainingSummaryCard() {
  return <HomeCard className="hub-certificates" title="VNDRLY/U Certificates" titleContent={<VndrlyUWordmark />} subtitle="Your certificates and assigned courses" icon={GraduationCap} actions={<TrainingCompletionTotal />}>
    <div className="hub-training-content"><CertificationProgress embedded /></div>
  </HomeCard>;
}
