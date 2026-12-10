import React from "react";
import TicketTracking from "../../vwin-admin-native/src/admin/operations/TicketTracking";
import AdminWebHost from "@/components/admin/AdminWebHost";

export default function TicketsScreen() {
  return (
    <AdminWebHost route="/tickets" askvTestID="tickets-askv">
      <TicketTracking />
    </AdminWebHost>
  );
}
