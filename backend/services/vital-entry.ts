import { z } from "zod";

const optionalNote = z.string().trim().min(1).max(4000).optional();

// Broad entry bounds for the academic prototype, not clinical alert thresholds.
export const vitalEntry = z.object({
  residentId: z.string().min(1),
  systolic: z.number().int().min(1).max(350).optional(),
  diastolic: z.number().int().min(1).max(350).optional(),
  pulse: z.number().int().min(1).max(350).optional(),
  temperature: z.number().min(20).max(50).optional(),
  oxygen: z.number().int().min(1).max(100).optional(),
  note: optionalNote,
}).refine(value => (value.systolic === undefined) === (value.diastolic === undefined), "Enter both blood pressure values.")
  .refine(value => [value.systolic, value.pulse, value.temperature, value.oxygen].some(v => v !== undefined), "Enter at least one vital sign.");
