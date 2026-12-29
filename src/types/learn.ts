import { ProjectTemplate } from '../data/templates';

export type LearnTier = 'Basics' | 'Intermediate' | 'Advanced';

export interface ComponentGuide {
  /** Matches ComponentDef.type in src/data/components.ts */
  type: string;
  /** Friendly beginner display name */
  title: string;
  /** Ultra-short hover hint (<= 8 words) shown immediately on hover */
  shortTip?: string;
  /** One-sentence plain-English explanation */
  whatIsIt: string;
  /** How it works under the hood in short, accessible words */
  howItWorks: string;
  /** Short rule or formula, e.g. "V = I × R" */
  formula?: string;
  /** Polarity or pin orientation tip, e.g. "Long leg (+) is Anode, flat edge (−) is Cathode" */
  polarityTip?: string;
  /** Common beginner mistake to avoid */
  watchOut?: string;
  /** Short tags for quick scanning */
  tags: string[];
}

export interface LearnStep {
  id: string;
  title: string;
  instruction: string;
  /** Optional component ID inside the level circuit to highlight/focus in 3D */
  focusCompId?: string;
  /** Short hint shown below the step */
  hint?: string;
}

export type LearnControl =
  | {
      kind: 'slider';
      id: string;
      label: string;
      unit: string;
      min: number;
      max: number;
      step: number;
      target:
        | { scope: 'compProp'; compId: string; propKey: string }
        | { scope: 'env'; envKey: 'temperatureC' | 'lightLux' };
      helper?: string;
    }
  | {
      kind: 'toggle';
      id: string;
      label: string;
      compId: string;
      onLabel: string;
      offLabel: string;
      helper?: string;
    }
  | {
      kind: 'momentary';
      id: string;
      label: string;
      compId: string;
      helper?: string;
    };

export interface LearnCheckpoint {
  question: string;
  options: { id: string; label: string }[];
  correctOptionId: string;
  explanation: string;
}

export interface LearnLevel {
  id: string;
  order: number; // 1..8
  tier: LearnTier;
  title: string;
  subtitle: string;
  summary: string;
  theoryConcept: string;
  keyFormula?: string;
  /** Honest note if the live solver simplifies a physical phenomenon */
  simulatorNote?: string;
  estimatedMinutes: number;
  /** Show compact live waveform scope below the guided panel */
  showScope?: boolean;
  /** Show compact Arduino sketch preview for MCU levels */
  showCodePreview?: boolean;
  /** Finished working circuit displayed immediately when the level opens */
  circuit: ProjectTemplate;
  /** Level-specific role descriptions keyed by CircuitComponent.id */
  componentRoles: Record<string, string>;
  /** Guided steps walking the learner through this finished circuit */
  steps: LearnStep[];
  /** Curated interactive controls inside the guided panel */
  controls: LearnControl[];
  /** Quick single-question check required to mark level complete & unlock next */
  checkpoint: LearnCheckpoint;
}

export interface LearnProgressState {
  version: 1;
  completedIds: string[];
  lastLevelId: string | null;
}
