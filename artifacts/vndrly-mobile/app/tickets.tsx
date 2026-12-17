import React from "react";
import TicketTracking from "../../vwin-admin-native/src/admin/operations/TicketTracking";
import AdminWebHost from "@/components/admin/AdminWebHost";
import { ScrollView } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import {useQueryClient} from "@tanstack/react-query";
import HomeDashboardTasks from "@/components/work-hub/HomeDashboardTasks";
import CreateTaskButton from "@/components/work-hub/CreateTaskButton";
import FieldWorkMasterCard from "@/components/FieldWorkMasterCard";

export default function TicketsScreen() {
  const { user,activeMembership } = useAuth();
  const cache=useQueryClient();
  const admin=!user?.managedSubcontractor&&(user?.role==="admin"||activeMembership?.role==="admin");
  if (user?.role === "field_employee") return <ScrollView><FieldWorkMasterCard /></ScrollView>;
  return (
    <AdminWebHost route="/tickets" askvTestID="tickets-askv">
      <TicketTracking assignmentBuilder={admin?<HomeDashboardTasks title="Ticket Assignment Builder" action={<CreateTaskButton label="Add Ticket Assignment" requireAssignment onSaved={()=>cache.invalidateQueries({queryKey:["work-hub"]})}/>} />:undefined} />
    </AdminWebHost>
  );
}
