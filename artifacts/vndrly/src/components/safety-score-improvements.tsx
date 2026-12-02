import "@/pages/safety-rubric.css";
import {Link} from 'wouter';
import {useTranslation} from 'react-i18next';
import {useSafetyRubric} from '@/hooks/use-safety-rubric';
export function SafetyScoreImprovements(){
 const {i18n}=useTranslation(),rubric=useSafetyRubric();const es=i18n.language?.startsWith('es');
 return <div className="safety-score-improvements">
 <div className="safety-score-improvements-heading"><strong>{es?'Mejora tu puntuación de seguridad':'Improve your safety score'}</strong><Link href="/safety-rubric">{es?'Rúbrica de seguridad':'Safety Rubric'}</Link></div>
 {rubric.data?.recommendations.map(action=><Link className="safety-score-recommendation" key={action.id} href={action.href}><span>{action.title}</span><small>{action.reason}</small>{action.basis==='rubric'&&action.deltaPoints!==null&&<small>{es?'Crédito potencial tras revisión':'Potential rubric credit after review'}: +{action.deltaPoints.toFixed(2)}</small>}</Link>)}
 </div>;
}
