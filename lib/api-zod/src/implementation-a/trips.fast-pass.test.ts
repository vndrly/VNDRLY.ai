import { describe, it, expect } from "vitest";
import { FastPassTripInputSchema } from "./trips";
const identity = { firstName:"Test",lastName:"Driver",company:"Registered company",vehiclePlate:"ABC123",plateState:"TX" };
describe("Fast Pass planning",()=>{
 it("rejects departure before arrival",()=>expect(FastPassTripInputSchema.safeParse({identity,destinationId:null,plannedArrivalAt:"2026-12-22T12:00:00Z",plannedDepartureAt:"2026-12-22T11:00:00Z"}).success).toBe(false));
 it("accepts planned in and out without claiming clearance",()=>{const pass=FastPassTripInputSchema.parse({identity,destinationId:null,plannedArrivalAt:"2026-12-22T12:00:00Z",plannedDepartureAt:"2026-12-22T13:00:00Z"});expect(pass).not.toHaveProperty("clearance");});
});
