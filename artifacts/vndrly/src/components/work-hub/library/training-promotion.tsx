import { BookOpen, GraduationCap, ClipboardCheck, ChartNoAxesCombined } from "lucide-react";
import "./training-promotion.css";

export default function TrainingPromotion() {
 return <aside className="training-promotion" aria-label="VNDRLY/U training service">
  <div className="training-promotion-copy">
   <p className="training-promotion-eyebrow"><GraduationCap aria-hidden="true"/>VNDRLY/U · BUILT FOR YOUR PEOPLE</p>
   <h3>Build the skills.<br/><span>See the results.</span></h3>
   <p className="training-promotion-lead">Turn training into confidence in the field. Give your team one place to learn, practice, and demonstrate the skills your operation depends on.</p>
   <ul><li><BookOpen aria-hidden="true"/><span>Learn at your own pace</span></li><li><ClipboardCheck aria-hidden="true"/><span>Verify real-world skills</span></li><li><ChartNoAxesCombined aria-hidden="true"/><span>Track progress clearly</span></li></ul>
   <p className="training-promotion-options">Bring courses, certifications, company materials, assessments, and practicals together. Employees pick up where they left off, while your Report Card keeps progress and outstanding requirements in view.</p>
  </div>
  <div className="training-promotion-visual" aria-hidden="true"><GraduationCap/><BookOpen/><p>YOUR PEOPLE.<br/><strong>PREPARED.</strong></p></div>
 </aside>;
}
