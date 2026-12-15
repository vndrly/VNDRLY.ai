import React from "react";
import TicketTracking from "../../vwin-admin-native/src/admin/operations/TicketTracking";
import AdminWebHost from "@/components/admin/AdminWebHost";
import { ScrollView } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import FieldWorkMasterCard from "@/components/FieldWorkMasterCard";

export default function TicketsScreen() {
  const { user } = useAuth();
  if (user?.role === "field_employee") return <ScrollView><FieldWorkMasterCard /></ScrollView>;
  return (
    <AdminWebHost route="/tickets" askvTestID="tickets-askv">
      <TicketTracking />
    </AdminWebHost>
  );
}
