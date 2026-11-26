import { z } from "zod";

export const createLearnerSchema = z.object({
  guardianName: z.string().trim().min(2).max(120),
  guardianEmail: z.email().max(254),
  guardianPhone: z.string().trim().min(7).max(32),
  learnerName: z.string().trim().min(2).max(120),
  learnerEmail: z.email().max(254),
  grade: z.coerce.number().int().min(10).max(12),
  packageTier: z.enum(["core", "extended", "complete"]),
});

export type CreateLearnerInput = z.infer<typeof createLearnerSchema>;

export const onboardingSchema = z.object({
  learningPreferences: z.enum(["visual", "worked_examples", "reading", "discussion", "mixed"]),
  confidence: z.enum(["very_confident", "mostly_confident", "unsure", "need_support"]),
  interests: z.array(z.string().min(1).max(60)).min(1).max(8),
  goals: z.string().trim().min(10).max(1000),
  studyHabits: z.enum(["planned", "short_sessions", "deadline_driven", "still_developing"]),
});
