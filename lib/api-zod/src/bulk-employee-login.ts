import { z } from "zod/v4";

export const BULK_EMPLOYEE_LOGIN_FIELDS = ["firstName", "lastName", "email", "password", "language"] as const;
export const bulkEmployeeLoginRowSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters").max(256),
  language: z.enum(["en", "es", "pt"], { error: "Language must be 'en', 'es', or 'pt'" }),
}).strict();
export type BulkEmployeeLoginRow = z.infer<typeof bulkEmployeeLoginRowSchema>;
