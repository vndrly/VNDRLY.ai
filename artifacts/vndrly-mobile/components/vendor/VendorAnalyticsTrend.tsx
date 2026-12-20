import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";
import type { VendorOperatingAnalytics } from "@workspace/api-zod";
import { useBrand } from "@/hooks/use-brand";

export function analyticsTrendScale(trend:VendorOperatingAnalytics["trend"]) {
  const peak=Math.max(1,...trend.flatMap(point=>[point.tickets,point.closed]));
  const step=Math.max(1,Math.ceil(peak/4));
  return {maximum:step*4,ticks:[0,step,step*2,step*3,step*4]};
}

/** Native SVG counterpart of the web's paired Created/Closed bar chart. */
export default function VendorAnalyticsTrend({trend,spanish}:{trend:VendorOperatingAnalytics["trend"];spanish:boolean}) {
  const {primary}=useBrand(),[width,setWidth]=useState(320),[selected,setSelected]=useState<number|null>(null);
  const {maximum,ticks}=analyticsTrendScale(trend),left=34,right=8,top=12,bottom=184;
  const plot=Math.max(1,width-left-right),step=plot/Math.max(1,trend.length),bar=Math.min(30,Math.max(3,(step-12)/2));
  const y=(value:number)=>bottom-(bottom-top)*value/maximum;
  const created=spanish?"Creados":"Created",closed=spanish?"Cerrados":"Closed";
  return <View onLayout={event=>setWidth(Math.max(160,event.nativeEvent.layout.width))} style={{height:230,minWidth:0}}>
    <Svg width={width} height={212} accessibilityLabel={spanish?"Trabajo recibido y cerrado":"Work arriving and closing"}>
      {ticks.map(value=><React.Fragment key={value}><Line x1={left} x2={width-right} y1={y(value)} y2={y(value)} stroke="#ffffff18"/><SvgText x={left-6} y={y(value)+4} fill="#c6cbd1" fontSize={12} fontFamily="Inter_400Regular" textAnchor="end">{value}</SvgText></React.Fragment>)}
      {trend.map((point,index)=>{
        const middle=left+step*(index+.5);
        return <React.Fragment key={point.month}>
          <Rect x={middle-bar-2} y={y(point.tickets)} width={bar} height={bottom-y(point.tickets)} rx={4} fill={primary} accessible accessibilityLabel={`${point.month}, ${created}: ${point.tickets}`} onPress={()=>setSelected(index)}/>
          <Rect x={middle+2} y={y(point.closed)} width={bar} height={bottom-y(point.closed)} rx={4} fill="#b8bec6" accessible accessibilityLabel={`${point.month}, ${closed}: ${point.closed}`} onPress={()=>setSelected(index)}/>
          <SvgText x={middle} y={204} fill="#c6cbd1" fontSize={12} fontFamily="Inter_400Regular" textAnchor="middle">{point.month}</SvgText>
        </React.Fragment>;
      })}
    </Svg>
    <View style={s.legend}><View style={[s.key,{backgroundColor:primary}]}/><Text style={s.label}>{created}</Text><View style={[s.key,{backgroundColor:"#b8bec6"}]}/><Text style={s.label}>{closed}</Text></View>
    {selected!==null&&trend[selected]&&<Pressable accessibilityLabel={spanish?"Cerrar detalle del gráfico":"Close chart detail"} onPress={()=>setSelected(null)} style={[s.tooltip,{borderColor:primary}]}><Text style={s.label}>{trend[selected].month}</Text><Text style={[s.label,{color:primary}]}>{created}: {trend[selected].tickets}</Text><Text style={s.label}>{closed}: {trend[selected].closed}</Text></Pressable>}
  </View>;
}
const s=StyleSheet.create({legend:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6},key:{width:12,height:12,borderRadius:2},label:{fontFamily:"Inter_400Regular",fontSize:12,lineHeight:16,color:"#ececec"},tooltip:{position:"absolute",top:20,right:12,borderWidth:1,borderRadius:8,padding:10,gap:4,backgroundColor:"#242424"}});
