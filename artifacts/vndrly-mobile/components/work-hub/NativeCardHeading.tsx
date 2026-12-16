import React from 'react';
import {Text,View} from 'react-native';
import {useColors} from '@/hooks/useColors';
import WorkHubIcon,{type WorkHubIconName} from './WorkHubIcon';

/** Same fallback title-icon mapping as the web CardHeading. */
export function cardHeadingIcon(title:string):WorkHubIconName{
 const text=title.toLocaleLowerCase();
 return /alert|warn|flag|riesgo|aviso|exception|attention|gap/.test(text)?'alert-triangle'
 :/certif|compliance|safety|seguridad|credential|training|license|verific/.test(text)?'shield-check'
 :/staff|employee|people|person|crew|team|member|empleado|miembro/.test(text)?'users'
 :/invoice|bill|receipt|factura|1099|tax/.test(text)?'receipt'
 :/pay|financ|balance|spend|budget|cost|pago|contab/.test(text)?'wallet'
 :/shift|schedule|calendar|meeting|turno|calendario|reunión|coverage/.test(text)?'calendar-days'
 :/time|hour|watch|hora|guardia/.test(text)?'clock-3'
 :/task|checklist|tarea|assignment|action/.test(text)?'clipboard-list'
 :/map|site|gate|location|route|sitio|acceso|ubicación|directions/.test(text)?'map-pin'
 :/vehicle|truck|fleet|driver|trip|run|load|dispatch|camión|conductor/.test(text)?'truck'
 :/histor|activity|audit|replay|actividad/.test(text)?'history'
 :/report|analytic|metric|trend|pipeline|statistic|informe/.test(text)?'bar-chart-3'
 :/file|note|document|library|record|nota|archivo/.test(text)?'file-text'
 :/notification|notificación/.test(text)?'bell'
 :/chat|conversation|message|call|mensaje|llamada/.test(text)?'message-square'
 :/camera|video|photo|foto|cámara/.test(text)?'camera'
 :/inventory|equipment|asset|part|product|inventario/.test(text)?'package'
 :/setting|config|preference|policy|admin|role|ajuste/.test(text)?'settings-2'
 :/company|vendor|partner|business|empresa|proveedor|contact/.test(text)?'briefcase-business':'panels-top-left';
}
export default function NativeCardHeading({title}:{title:string}){
 const {primary}=useColors();
 return <View style={{flexDirection:'row',alignItems:'flex-start',gap:8,minWidth:0}}><WorkHubIcon name={cardHeadingIcon(title)} color={primary}/><Text accessibilityRole="header" style={{flexShrink:1,color:'#ececec',fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:17,lineHeight:22}}>{title}</Text></View>;
}
