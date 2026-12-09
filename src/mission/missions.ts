import type { LabId } from "../challenges/types";

/**
 * Weekly missions. A mission is a short story with a few steps, each a lab visit or a challenge from the catalog.
 * It adds no new challenges: every step points at one that already exists, so the correctness gate covers it.
 * Only one mission is shipped for now. More come when there are learners to ask what they want.
 */
export type MissionStep =
  | { id: string; kind: "lab"; lab: LabId; title: string; task: string }
  | { id: string; kind: "challenge"; challengeId: string; title: string; task: string };

export interface Mission {
  id: string;
  title: string;
  story: string;
  /** The lab the story happens in. */
  lab: LabId;
  steps: MissionStep[];
}

export const fixBrokenPipeline: Mission = {
  id: "fix-a-broken-pipeline",
  title: "Fix a broken pipeline",
  story: "A pipeline has come back from the fab with its hazard hardware in a bad state. Find out what a machine without forwarding costs, name the missing forwarding path on a broken one, then choose the branch policy that brings its loops back within budget.",
  lab: "pipeline",
  steps: [
    {
      id: "see-the-damage", kind: "lab", lab: "pipeline", title: "See the damage",
      task: "Open the pipeline lab and run the sample with forwarding on, then off. Count the stall bubbles in the diagram. Then turn hazard detection off and watch what the machine computes.",
    },
    {
      id: "measure-the-damage", kind: "challenge", challengeId: "predict-pipeline-dependency-chain", title: "Measure the damage",
      task: "Predict how many cycles a dependency chain loses when nothing is forwarded.",
    },
    {
      id: "diagnose", kind: "challenge", challengeId: "find-bug-pipeline-forwarding", title: "Diagnose the broken machine",
      task: "One forwarding path is missing. Read the registers it ended with and name the fault.",
    },
    {
      id: "repair", kind: "challenge", challengeId: "pipeline-pick-branch-policy", title: "Choose the repair",
      task: "Pick the branch policy that brings every program within its cycle budget.",
    },
  ],
};

export const MISSIONS: Mission[] = [fixBrokenPipeline];
