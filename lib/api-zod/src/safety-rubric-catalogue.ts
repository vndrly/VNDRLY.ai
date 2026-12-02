export type RubricGroupId = 'leadership'|'participation'|'identification'|'controls'|'training'|'improvement'|'coordination';
export type RubricCriterion = {id:string;groupId:RubricGroupId;title:string;sourceRefs:{title:string;url:string;edition:string}[];applicabilityRuleId:string;evidenceRuleId:string;reviewPolicyId:string;ratingAnchors:readonly string[]};
const anchors = ['Verified not implemented','Documented responsibilities/process; operational implementation not established','Implemented with evidenced deficiencies','Current evidence verifies full implementation and effectiveness'] as const;
const criteria = [
  {
    "id": "leadership-01",
    "groupId": "leadership",
    "title": "Written safety policy",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "leadership-02",
    "groupId": "leadership",
    "title": "Visible leadership commitment",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "leadership-03",
    "groupId": "leadership",
    "title": "Safety goals and action plans",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "leadership-04",
    "groupId": "leadership",
    "title": "Resources for safety work",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "leadership-05",
    "groupId": "leadership",
    "title": "Assigned safety responsibilities",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "leadership-06",
    "groupId": "leadership",
    "title": "Recognition of worker participation",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=1",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-01",
    "groupId": "participation",
    "title": "Worker involvement in safety decisions",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-02",
    "groupId": "participation",
    "title": "Reporting knowledge",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-03",
    "groupId": "participation",
    "title": "Reporting without retaliation",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-04",
    "groupId": "participation",
    "title": "Prompt acknowledgement of concerns",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-05",
    "groupId": "participation",
    "title": "Resolution tracked with worker input",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-06",
    "groupId": "participation",
    "title": "Access to hazard information",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-07",
    "groupId": "participation",
    "title": "Worker roles in program activities",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-08",
    "groupId": "participation",
    "title": "Accessible participation across languages and skills",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "participation-09",
    "groupId": "participation",
    "title": "Authority to stop unsafe work",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=2",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-01",
    "groupId": "identification",
    "title": "Review existing hazard information",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-02",
    "groupId": "identification",
    "title": "Regular workplace inspections",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-03",
    "groupId": "identification",
    "title": "Inspect vehicles and operational areas",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-04",
    "groupId": "identification",
    "title": "Assess changes before implementation",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-05",
    "groupId": "identification",
    "title": "Evaluate occupational health exposures",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-06",
    "groupId": "identification",
    "title": "Analyze incident and hazard trends",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-07",
    "groupId": "identification",
    "title": "Investigate incidents and near misses",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-08",
    "groupId": "identification",
    "title": "Assess emergencies and nonroutine tasks",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-09",
    "groupId": "identification",
    "title": "Assess severity likelihood and exposure",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-10",
    "groupId": "identification",
    "title": "Use interim controls",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "identification-11",
    "groupId": "identification",
    "title": "Address serious recognized hazards promptly",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=4",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-01",
    "groupId": "controls",
    "title": "Identify suitable control options",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-02",
    "groupId": "controls",
    "title": "Apply the hierarchy of controls",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-03",
    "groupId": "controls",
    "title": "Maintain a hazard control plan",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-04",
    "groupId": "controls",
    "title": "Install controls promptly",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-05",
    "groupId": "controls",
    "title": "Use interim protections",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-06",
    "groupId": "controls",
    "title": "Involve workers in control selection",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-07",
    "groupId": "controls",
    "title": "Protect emergency and nonroutine work",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "controls-08",
    "groupId": "controls",
    "title": "Verify effectiveness and maintain controls",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=6",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-01",
    "groupId": "training",
    "title": "Explain the safety program",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-02",
    "groupId": "training",
    "title": "Explain employer responsibilities",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-03",
    "groupId": "training",
    "title": "Explain each worker’s role",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-04",
    "groupId": "training",
    "title": "Teach reporting procedures and contacts",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-05",
    "groupId": "training",
    "title": "Explain participation and reporting rights",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-06",
    "groupId": "training",
    "title": "Complete required role training",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "role-training",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-07",
    "groupId": "training",
    "title": "Teach hazard recognition and controls",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-08",
    "groupId": "training",
    "title": "Allow questions and feedback",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-09",
    "groupId": "training",
    "title": "Prepare managers for their safety duties",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-10",
    "groupId": "training",
    "title": "Train when work hazards change",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "training-11",
    "groupId": "training",
    "title": "Deliver understandable accessible training",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=7",
        "edition": "December 2017"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-01",
    "groupId": "improvement",
    "title": "Track program goals with indicators",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-02",
    "groupId": "improvement",
    "title": "Use leading and lagging indicators",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-03",
    "groupId": "improvement",
    "title": "Share performance findings with workers",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-04",
    "groupId": "improvement",
    "title": "Conduct initial and periodic program reviews",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-05",
    "groupId": "improvement",
    "title": "Include workers in program reviews",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "improvement-06",
    "groupId": "improvement",
    "title": "Check processes and correct deficiencies",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=9",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-01",
    "groupId": "coordination",
    "title": "Agree responsibilities before mobilization",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-02",
    "groupId": "coordination",
    "title": "Exchange site hazards and controls",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-03",
    "groupId": "coordination",
    "title": "Share incident findings between organizations",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-04",
    "groupId": "coordination",
    "title": "Communicate contractor-created hazards",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-05",
    "groupId": "coordination",
    "title": "Provide prework site information and visits",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-06",
    "groupId": "coordination",
    "title": "Communicate nonroutine and emergency changes",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-07",
    "groupId": "coordination",
    "title": "Specify safety expectations in contracts",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-08",
    "groupId": "coordination",
    "title": "Coordinate scheduling and simultaneous work",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-09",
    "groupId": "coordination",
    "title": "Verify staffing-agency training and equipment",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  },
  {
    "id": "coordination-10",
    "groupId": "coordination",
    "title": "Align policies and escalation contacts",
    "sourceRefs": [
      {
        "title": "OSHA Safety and Health Program Audit Tool",
        "url": "https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf#page=10",
        "edition": "December 2017"
      },
      {
        "title": "IOGP 423 implementation: Execution and Close-out",
        "url": "https://www.iogp.org/wp-content/uploads/2021/07/IOGP423_InfoSheet_ExecutionClose-out.pdf",
        "edition": "2021 information sheet; thematic crosswalk, not423-01 workbook scoring"
      }
    ],
    "applicabilityRuleId": "organization-scope",
    "evidenceRuleId": "reviewed-implementation",
    "reviewPolicyId": "source-expiry-and-change"
  }
];
export const SAFETY_RUBRIC_V2 = {
 version:'vndrly-safety-rubric-2.0.0',
 groups:[
  {
    "id": "leadership",
    "title": "Management leadership",
    "weight": 14.285714285714286
  },
  {
    "id": "participation",
    "title": "Worker participation",
    "weight": 14.285714285714286
  },
  {
    "id": "identification",
    "title": "Hazard identification and assessment",
    "weight": 14.285714285714286
  },
  {
    "id": "controls",
    "title": "Hazard prevention and control",
    "weight": 14.285714285714286
  },
  {
    "id": "training",
    "title": "Education and training",
    "weight": 14.285714285714286
  },
  {
    "id": "improvement",
    "title": "Program evaluation and improvement",
    "weight": 14.285714285714286
  },
  {
    "id": "coordination",
    "title": "Host and contractor coordination",
    "weight": 14.285714285714286
  }
],
 criteria:criteria.map(c=>({...c,groupId:c.groupId as RubricGroupId,ratingAnchors:anchors})),
 sourceEditions:['OSHA SHP Audit Tool December2017','IOGP423 implementation information sheet2021'],
 policy:'Seven equally weighted areas. This numerical policy is VNDRLY’s, not an OSHA or IOGP rating. Unassessed evidence is not a finding of unsafe work.',
} as const;
