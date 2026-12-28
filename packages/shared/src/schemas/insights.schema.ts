import type { Difficulty, Language } from '../enums.js';

export interface ActivityDayDTO {
  date: string; // YYYY-MM-DD (UTC)
  matches: number;
  submissions: number;
  total: number;
}

export interface LanguageBreakdownDTO {
  language: Language;
  submissions: number;
  accepted: number;
}

export interface DifficultySolvedDTO {
  difficulty: Difficulty;
  solved: number;
}

export interface EarnedMilestoneDTO {
  id: string;
  title: string;
  description: string;
}

export interface UserInsightsDTO {
  solvedProblemsCount: number;
  activeStreakDays: number;
  longestStreakDays: number;
  activityDays: ActivityDayDTO[];
  languageBreakdown: LanguageBreakdownDTO[];
  difficultyBreakdown: DifficultySolvedDTO[];
  milestones: EarnedMilestoneDTO[];
}

export interface UserInsightsResponse {
  insights: UserInsightsDTO;
}
