export type RankTrack = "sergeant" | "lieutenant" | "detective" | "tcole_proficiency";

export type PromoDomain =
  | "texas_penal_code"
  | "code_of_criminal_procedure"
  | "constitutional_law"
  | "supervision_leadership"
  | "use_of_force";

export interface RankTrackMeta {
  id: RankTrack;
  label: string;
  shortLabel: string;
  subtitle: string;
  examFormat: string;
  cutScore: number;
  competitiveScore: number;
  targetAgencies: string[];
}

export interface DomainMeta {
  id: PromoDomain;
  label: string;
  shortLabel: string;
  statuteScope: string;
  weightPercent: number;
}

export interface PromoQuestion {
  id: string;
  rankTrack: RankTrack;
  domain: PromoDomain;
  difficulty: "core" | "advanced" | "command";
  citation: string;
  prompt: string;
  choices: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  rationale: string;
  estimatedSeconds: number;
}

export interface OralBoardRubricItem {
  id: string;
  category:
    | "command_presence"
    | "policy_citation"
    | "officer_safety"
    | "de_escalation"
    | "documentation";
  categoryLabel: string;
  criterion: string;
  points: number;
}

export interface OralBoardScenario {
  id: string;
  rankTrack: RankTrack;
  title: string;
  agencyContext: string;
  timeLimitMinutes: number;
  briefing: string;
  complicatingFactors: string[];
  rubric: OralBoardRubricItem[];
  modelResponseOutline: string[];
}

export const RANK_TRACKS: RankTrackMeta[] = [
  {
    id: "sergeant",
    label: "Patrol Sergeant",
    shortLabel: "Sergeant",
    subtitle: "First-line field supervision, Texas Penal Code & CCP Ch. 14/18, use-of-force review, and oral board leadership.",
    examFormat: "100-item written statutory + 3-station assessment center",
    cutScore: 70,
    competitiveScore: 86,
    targetAgencies: ["Classen-Buck", "Lubbock PD", "CLEAT", "AACOG"],
  },
  {
    id: "lieutenant",
    label: "Watch Commander / Lieutenant",
    shortLabel: "Lieutenant",
    subtitle: "Command-level ICS/NIMS, Brady/Giglio & Ch. 614 internal investigations, constitutional liability, and shift governance.",
    examFormat: "100-item command policy + in-basket & tactical briefing",
    cutScore: 75,
    competitiveScore: 88,
    targetAgencies: ["Lubbock PD", "CLEAT", "Classen-Buck", "AACOG"],
  },
  {
    id: "detective",
    label: "Criminal Investigator / Detective",
    shortLabel: "Detective",
    subtitle: "Search warrant affidavits (CCP Art. 18.01), custodial interrogation (Art. 38.22), case filing elements, and lineup compliance.",
    examFormat: "75-item statutory & investigative case-file exam",
    cutScore: 75,
    competitiveScore: 85,
    targetAgencies: ["Classen-Buck", "AACOG", "Lubbock PD", "CLEAT"],
  },
  {
    id: "tcole_proficiency",
    label: "TCOLE Proficiency & Licensing",
    shortLabel: "TCOLE Proficiency",
    subtitle: "Intermediate/Advanced/Master Peace Officer & licensing mastery across Texas statutes, constitutional law, and crisis response.",
    examFormat: "TCOLE BPOC / Intermediate & Advanced statutory drill",
    cutScore: 70,
    competitiveScore: 85,
    targetAgencies: ["Classen-Buck", "AACOG", "CLEAT", "Lubbock PD"],
  },
];

export const PROMO_DOMAINS: DomainMeta[] = [
  {
    id: "texas_penal_code",
    label: "Texas Penal Code",
    shortLabel: "Penal Code",
    statuteScope: "PC Ch. 6–9, 19–22, 29–31, 38, 49",
    weightPercent: 24,
  },
  {
    id: "code_of_criminal_procedure",
    label: "Code of Criminal Procedure",
    shortLabel: "Texas CCP",
    statuteScope: "CCP Ch. 2, 14, 15, 18, 38",
    weightPercent: 22,
  },
  {
    id: "constitutional_law",
    label: "Constitutional Search & Seizure",
    shortLabel: "Constitutional",
    statuteScope: "4th / 5th / 6th / 14th Amendments & SCOTUS",
    weightPercent: 20,
  },
  {
    id: "supervision_leadership",
    label: "Supervision, Policy & Governance",
    shortLabel: "Supervision",
    statuteScope: "TX Gov't Code Ch. 614, Garrity, ICS/NIMS",
    weightPercent: 18,
  },
  {
    id: "use_of_force",
    label: "Use of Force & Oral Board",
    shortLabel: "Use of Force",
    statuteScope: "PC Ch. 9, Graham, Garner, Duty to Intervene",
    weightPercent: 16,
  },
];

export const PROMO_QUESTIONS: PromoQuestion[] = [
  // ==================== SERGEANT TRACK ====================
  {
    id: "sgt-pc-01",
    rankTrack: "sergeant",
    domain: "texas_penal_code",
    difficulty: "core",
    citation: "Texas Penal Code § 38.04(b)(2)(A)",
    prompt:
      "During a nighttime patrol stop, a driver with no prior convictions intentionally flees from a marked patrol unit with emergency lights and siren activated, using a pickup truck to evade detention. Under Texas Penal Code § 38.04, what is the proper offense level?",
    choices: [
      "Class A misdemeanor (Evading Arrest or Detention)",
      "State jail felony (enhanced only if a prior evading conviction exists)",
      "Third-degree felony (actor uses a vehicle while in flight)",
      "Second-degree felony automatically whenever emergency lights are ignored",
    ],
    correctIndex: 2,
    rationale:
      "Under Texas Penal Code § 38.04(b)(2)(A), intentionally fleeing in a vehicle from a person the actor knows is a peace officer attempting lawfully to arrest or detain is a third-degree felony even without prior convictions. Note: Evading on foot is a Class A misdemeanor (§ 38.04(b)), escalating to state jail felony with a prior conviction.",
    estimatedSeconds: 75,
  },
  {
    id: "sgt-ccp-02",
    rankTrack: "sergeant",
    domain: "code_of_criminal_procedure",
    difficulty: "advanced",
    citation: "Texas CCP Art. 14.03(a)(4)",
    prompt:
      "An officer responds to a family violence call 45 minutes after an altercation. The suspect is still on scene and the victim has visible swelling on her cheek, though the assault did not occur in the officer's presence. Under Texas CCP Art. 14.03(a)(4), may the officer make a warrantless arrest?",
    choices: [
      "No — Class A misdemeanor assaults must occur in the officer's presence or view to arrest without a warrant.",
      "Yes — a peace officer may arrest without a warrant when there is probable cause that the suspect committed an assault resulting in bodily injury to a member of the suspect's family or household.",
      "Only if the victim signs a notarized family violence affidavit before transport.",
      "Only if the suspect also violated an active Magistrate's Order for Emergency Protection (MOEP).",
    ],
    correctIndex: 1,
    rationale:
      "Texas CCP Art. 14.03(a)(4) expressly authorizes warrantless arrest of persons whom the peace officer has probable cause to believe have committed an assault resulting in bodily injury to a member of the person's family or household, even when the offense occurred outside the officer's presence.",
    estimatedSeconds: 75,
  },
  {
    id: "sgt-con-03",
    rankTrack: "sergeant",
    domain: "constitutional_law",
    difficulty: "advanced",
    citation: "Arizona v. Gant, 556 U.S. 332 (2009)",
    prompt:
      "Your patrol officer arrests a driver for an outstanding municipal traffic warrant, handcuffs the driver, and secures him inside the rear of the locked patrol car. Without consent or independent probable cause, the officer searches the vehicle's passenger compartment incident to arrest. As the reviewing Sergeant, how do you evaluate this search?",
    choices: [
      "Lawful — a full passenger-compartment search is always permitted whenever an occupant is arrested.",
      "Unlawful under Arizona v. Gant — the arrestee is secured out of reaching distance and it is not reasonable to believe evidence of the traffic warrant is inside the vehicle.",
      "Lawful under Terry v. Ohio as an automatic protective sweep of the vehicle.",
      "Lawful as long as the officer completes a tow sheet after discovering contraband.",
    ],
    correctIndex: 1,
    rationale:
      "Under Arizona v. Gant (2009), a search of a vehicle incident to arrest is constitutional only when (1) the arrestee is unsecured and within reaching distance of the passenger compartment, OR (2) it is reasonable to believe the vehicle contains evidence of the offense of arrest. Neither prong is met for a secured driver arrested on a traffic warrant.",
    estimatedSeconds: 80,
  },
  {
    id: "sgt-sup-04",
    rankTrack: "sergeant",
    domain: "supervision_leadership",
    difficulty: "core",
    citation: "Texas Gov't Code § 614.022 & § 614.023",
    prompt:
      "A citizen calls your shift phone complaining that one of your patrol officers was rude during a citation stop and demands immediate termination. Before any disciplinary action may be taken against the peace officer under Texas Gov't Code Ch. 614 Subchapter B, what is legally required?",
    choices: [
      "Only a verbal summary recorded in the Sergeant's shift log.",
      "The complaint must be in writing and signed by the person making the complaint, and a copy must be provided to the officer within a reasonable time after filing.",
      "A grand jury indictment must be issued prior to internal review.",
      "Only body-worn camera footage review is needed; written complaints are optional for municipal officers.",
    ],
    correctIndex: 1,
    rationale:
      "Under Texas Gov't Code §§ 614.022–614.023, to be considered by the head of a law enforcement agency, a complaint against a peace officer must be in writing and signed by the complainant, and a copy must be given to the officer within a reasonable time before disciplinary action may be imposed.",
    estimatedSeconds: 75,
  },
  {
    id: "sgt-uof-05",
    rankTrack: "sergeant",
    domain: "use_of_force",
    difficulty: "command",
    citation: "Texas Penal Code § 9.51(c) & Tennessee v. Garner",
    prompt:
      "While pursuing a burglary suspect fleeing on foot from an unoccupied commercial warehouse at 2:00 AM, an officer sees no weapon and has no indication the suspect harmed anyone. May the officer use deadly force to prevent escape under Texas Penal Code § 9.51(c) and Tennessee v. Garner?",
    choices: [
      "Yes — burglary is a felony, so deadly force is justified whenever a felon flees.",
      "Yes — Texas PC § 9.42 property defense automatically applies to peace officers making arrests.",
      "No — deadly force to prevent escape is unjustified unless the officer reasonably believes the suspect poses a substantial risk of death or serious bodily injury if arrest is delayed.",
      "Only if the officer first fires a warning shot into the ground.",
    ],
    correctIndex: 2,
    rationale:
      "Both Tennessee v. Garner (1985) and Texas Penal Code § 9.51(c) strictly limit deadly force to arrest/prevent escape to situations where non-deadly force is immediately necessary and the officer reasonably believes the conduct for which arrest is authorized included the use or attempted use of deadly force, OR there is a substantial risk that the person to be arrested will cause death or serious bodily injury to the actor or another if arrest is delayed.",
    estimatedSeconds: 80,
  },

  // ==================== LIEUTENANT TRACK ====================
  {
    id: "lt-sup-01",
    rankTrack: "lieutenant",
    domain: "supervision_leadership",
    difficulty: "command",
    citation: "Garrity v. New Jersey, 385 U.S. 493 (1967)",
    prompt:
      "As Watch Commander directing a parallel administrative and criminal review after an off-duty misconduct allegation, you order an officer to answer administrative questions under threat of termination for insubordination. How does Garrity v. New Jersey govern that compelled statement?",
    choices: [
      "The compelled administrative statement may be turned over directly to the District Attorney for criminal prosecution.",
      "The officer may refuse to answer administrative questions without facing departmental discipline.",
      "Statements compelled under threat of job loss cannot be used against the officer in a subsequent criminal prosecution, so strict administrative/criminal 'Garrity walls' must be maintained.",
      "Garrity applies only to non-sworn civilian personnel, not TCOLE-licensed officers.",
    ],
    correctIndex: 2,
    rationale:
      "Under Garrity v. New Jersey, while a department may compel an officer to answer narrowly tailored, job-related administrative questions under threat of termination, the Fifth Amendment prohibits using those compelled statements (or fruits derived from them) in criminal proceedings. Command must firewall IA from criminal investigators.",
    estimatedSeconds: 85,
  },
  {
    id: "lt-con-02",
    rankTrack: "lieutenant",
    domain: "constitutional_law",
    difficulty: "command",
    citation: "Brady v. Maryland (1963) & Giglio v. United States (1972)",
    prompt:
      "An internal investigation sustains a finding that a patrol officer intentionally fabricated a probable-cause statement in an incident report. Beyond internal discipline, what constitutional disclosure obligation must command coordinate with the prosecuting agency?",
    choices: [
      "None, because personnel files are strictly confidential and never trigger prosecutorial review.",
      "Brady/Giglio notification — sustained untruthfulness is material impeachment evidence that prosecutors are constitutionally obligated to disclose to criminal defendants in cases where the officer is a material witness.",
      "Disclosure is required only if the officer is indicted for perjury.",
      "Disclosure applies solely to federal task force officers, not Texas municipal or county officers.",
    ],
    correctIndex: 1,
    rationale:
      "Under Brady v. Maryland, Giglio v. United States, and Texas CCP Art. 39.14 (Michael Morton Act), sustained findings of dishonesty or integrity violations constitute material impeachment information that must be evaluated and disclosed by the prosecutor.",
    estimatedSeconds: 85,
  },
  {
    id: "lt-uof-03",
    rankTrack: "lieutenant",
    domain: "use_of_force",
    difficulty: "command",
    citation: "Texas CCP Art. 2.1387 (HB 929) & Graham v. Connor",
    prompt:
      "During a critical-incident review of a multi-officer arrest, body-worn camera footage shows a senior officer continuing knee strikes after the suspect is handcuffed and prone while a junior officer stands three feet away doing nothing. What statutory duty applies in Texas?",
    choices: [
      "No duty applies to a junior officer because rank hierarchy prevents intervening against a senior officer.",
      "Texas CCP Art. 2.1387 imposes an affirmative duty on a peace officer to intervene to stop or prevent another peace officer from using force that exceeds what is reasonable and necessary, and to promptly report the incident to a supervisor.",
      "Only a Sergeant or higher rank has a statutory duty to intervene.",
      "Intervention is purely optional unless the suspect requests medical aid.",
    ],
    correctIndex: 1,
    rationale:
      "Texas CCP Art. 2.1387 (enacted via HB 929) mandates that a peace officer has a duty to intervene to stop or prevent another officer from using excessive force against a person suspected of committing an offense, and must promptly report the violation to a supervisor.",
    estimatedSeconds: 80,
  },
  {
    id: "lt-ccp-04",
    rankTrack: "lieutenant",
    domain: "code_of_criminal_procedure",
    difficulty: "advanced",
    citation: "Texas CCP Art. 2.139 & Art. 2.1395 (Officer-Involved Shooting Reporting)",
    prompt:
      "Following an officer-involved shooting resulting in injury or death of a citizen in your patrol sector, what statutory state-level reporting deadline must command ensure is satisfied under Texas CCP Art. 2.139?",
    choices: [
      "Submit an annual summary to TCOLE at the close of the fiscal year.",
      "Submit a written report to the Texas Office of the Attorney General not later than the 30th day after the date of the officer-involved injury or death.",
      "File a notice with the county clerk within 90 days only if criminal charges are filed.",
      "No state report is required if the Texas Rangers assume investigative lead.",
    ],
    correctIndex: 1,
    rationale:
      "Under Texas CCP Art. 2.139, the law enforcement agency employing an officer involved in an officer-involved injury or death must complete and submit a written report to the Texas Attorney General not later than the 30th day after the incident.",
    estimatedSeconds: 80,
  },
  {
    id: "lt-pc-05",
    rankTrack: "lieutenant",
    domain: "texas_penal_code",
    difficulty: "advanced",
    citation: "Texas Penal Code § 39.03 (Official Oppression) & § 39.02",
    prompt:
      "A supervisor learns that an officer used department-issued NCIC/TCIC terminals to run license plates for a private friend's personal dispute with no law enforcement purpose. Which Texas Penal Code chapter and risk profile should command immediately evaluate?",
    choices: [
      "Penal Code Ch. 39 (Abuse of Official Capacity § 39.02 / Misuse of Official Information § 39.06) plus DPS CJIS audit sanctions.",
      "Penal Code Ch. 30 (Criminal Trespass) exclusively.",
      "Only a minor administrative policy counseling with no criminal or CJIS exposure.",
      "Penal Code § 42.01 (Disorderly Conduct).",
    ],
    correctIndex: 0,
    rationale:
      "Misusing government property/access or non-public official information for non-law-enforcement benefit implicates Texas Penal Code Ch. 39 (§ 39.02 Abuse of Official Capacity; § 39.06 Misuse of Official Information) as well as Texas DPS CJIS/TCIC terminal compliance sanctions.",
    estimatedSeconds: 75,
  },

  // ==================== DETECTIVE TRACK ====================
  {
    id: "det-ccp-01",
    rankTrack: "detective",
    domain: "code_of_criminal_procedure",
    difficulty: "advanced",
    citation: "Texas CCP Art. 38.22 § 3",
    prompt:
      "You conduct a custodial interrogation of a felony burglary suspect at the precinct interview room. Under Texas CCP Art. 38.22 § 3, what is required for an oral custodial statement (not leading to corroborating physical evidence) to be admissible in a Texas criminal trial?",
    choices: [
      "Only that two detectives witness the oral confession and sign a supplementary report.",
      "An electronic recording must be made, the five statutory Art. 38.22 § 2(a) warnings must appear on the recording before the statement, and the suspect must knowingly, intelligently, and voluntarily waive those rights.",
      "Standard Miranda warnings given verbally off-camera are sufficient in Texas state courts.",
      "A magistrate must personally sit inside the interview room during questioning.",
    ],
    correctIndex: 1,
    rationale:
      "Texas CCP Art. 38.22 § 3 is stricter than federal Miranda alone: oral custodial statements are generally inadmissible unless electronically recorded, the statutory warnings (including the explicit right to terminate the interview at any time) are on the recording, and the accused knowingly, intelligently, and voluntarily waives the rights.",
    estimatedSeconds: 85,
  },
  {
    id: "det-ccp-02",
    rankTrack: "detective",
    domain: "code_of_criminal_procedure",
    difficulty: "advanced",
    citation: "Texas CCP Art. 18.01(c) & Art. 18.02(a)(10)",
    prompt:
      "As a Detective drafting a 'mere evidence' search warrant under Texas CCP Art. 18.02(a)(10) (e.g., clothing or cell phone records not classified as contraband or stolen property), which judicial authority and affidavit facts are strictly required under Art. 18.01(c)?",
    choices: [
      "Any municipal court judge may sign it using a standard one-paragraph probable cause template.",
      "The affidavit must set forth sufficient facts establishing: (1) a specific offense was committed, (2) the specifically described property constitutes evidence of that offense or tends to show a particular person committed it, and (3) the property is located at the place to be searched — and it must be issued by a qualified court of record/district/statutory county judge as specified in Art. 18.01(c)/(i).",
      "No affidavit is needed if the District Attorney co-signs the warrant.",
      "Evidentiary warrants expire after 15 calendar days instead of 3 whole days.",
    ],
    correctIndex: 1,
    rationale:
      "CCP Art. 18.01(c) requires three specific probable-cause showings for an Art. 18.02(a)(10) evidentiary warrant and restricts which magistrates may sign them (generally judges of a municipal court of record or county court who are licensed attorneys, statutory county court judges, district judges, Court of Criminal Appeals/Supreme Court justices, subject to Art. 18.01(i) county exceptions).",
    estimatedSeconds: 90,
  },
  {
    id: "det-con-03",
    rankTrack: "detective",
    domain: "constitutional_law",
    difficulty: "advanced",
    citation: "Riley v. California, 573 U.S. 373 (2014) & Texas CCP Art. 18.0215",
    prompt:
      "Following a lawful felony narcotics arrest, a detective seizes the suspect's unlocked smartphone from his pocket. May the detective immediately scroll through text messages incident to arrest without a warrant or exigency?",
    choices: [
      "Yes, because the phone was unlocked and seized lawfully from the arrestee's person.",
      "No — under Riley v. California and Texas CCP Art. 18.0215, officers generally must obtain a search warrant before searching digital data on a cellular telephone unless a narrow, case-specific exception (consent, stolen/lost, or true imminent exigency) applies.",
      "Yes, provided the detective limits the search to calls made within the past 24 hours.",
      "Yes, if the suspect has a prior felony conviction.",
    ],
    correctIndex: 1,
    rationale:
      "Riley v. California (2014) and Texas CCP Art. 18.0215 strictly prohibit searching the digital contents of a cell phone incident to arrest without a warrant, absent verified consent or specific statutory exigent circumstances (such as imminent danger of life/serious bodily injury).",
    estimatedSeconds: 75,
  },
  {
    id: "det-pc-04",
    rankTrack: "detective",
    domain: "texas_penal_code",
    difficulty: "core",
    citation: "Texas Penal Code § 30.02(a)(1)–(3) (Burglary)",
    prompt:
      "A suspect walks into an unlocked attached residential garage without the homeowner's effective consent and steals a $1,200 generator. Under Texas Penal Code § 30.02, what is the proper charge and degree?",
    choices: [
      "Theft only (Class A misdemeanor), because the garage door was unlocked and no forced entry occurred.",
      "Burglary of a Building — State Jail Felony, because garages are never part of a habitation.",
      "Burglary of a Habitation — Second-Degree Felony (an attached garage is a structure appurtenant to or connected with a habitation, and 'enter' does not require breaking).",
      "Criminal Trespass — Class B misdemeanor.",
    ],
    correctIndex: 2,
    rationale:
      "Under Texas Penal Code § 30.01(1)(A), 'habitation' includes each structure appurtenant to or connected with the structure (such as an attached garage). Under § 30.02(a), entering without effective consent to commit theft does not require forced breaking; burglary of a habitation is a second-degree felony (§ 30.02(c)(2)).",
    estimatedSeconds: 75,
  },
  {
    id: "det-sup-05",
    rankTrack: "detective",
    domain: "supervision_leadership",
    difficulty: "advanced",
    citation: "Texas CCP Art. 38.20 (Eyewitness Identification Procedures)",
    prompt:
      "You are preparing a six-pack photographic lineup for an aggravated robbery witness. Under Texas CCP Art. 38.20 and LEMIT model policy, what practice best protects admissibility and prevents suggestive contamination?",
    choices: [
      "Have the lead detective who knows the suspect's identity administer the array while pointing out distinguishing tattoos.",
      "Use a double-blind (or blinded folder) administrator who does not know which photo is the suspect, use at least five similar fillers, give standard admonishments that the perpetrator may or may not be present, and document the witness's confidence statement verbatim.",
      "Show the witness a single booking photo first to confirm memory before displaying the six-pack.",
      "Allow two witnesses to view the photo array together so they can corroborate each other.",
    ],
    correctIndex: 1,
    rationale:
      "Texas CCP Art. 38.20 requires agencies to adopt written eyewitness identification policies modeled on LEMIT standards, emphasizing blind/blinded administration, uniform filler selection, standardized pre-lineup instructions, separate witness viewing, and immediate verbatim documentation of witness confidence.",
    estimatedSeconds: 80,
  },

  // ==================== TCOLE PROFICIENCY TRACK ====================
  {
    id: "tcole-pc-01",
    rankTrack: "tcole_proficiency",
    domain: "texas_penal_code",
    difficulty: "core",
    citation: "Texas Penal Code § 6.03 (Culpable Mental States)",
    prompt:
      "Which list accurately orders the four culpable mental states defined in Texas Penal Code § 6.03 from HIGHEST to LOWEST degree of culpability?",
    choices: [
      "Knowingly, Intentionally, Recklessly, Criminal Negligence",
      "Intentionally, Knowingly, Recklessly, Criminal Negligence",
      "Willfully, Maliciously, Recklessly, Negligently",
      "Intentionally, Recklessly, Knowingly, Strict Liability",
    ],
    correctIndex: 1,
    rationale:
      "Texas Penal Code § 6.02(d) and § 6.03 classify culpable mental states from highest to lowest as: (1) Intentional, (2) Knowing, (3) Reckless, and (4) Criminal Negligence. Proof of a higher mental state also proves any lower required mental state (§ 6.02(e)).",
    estimatedSeconds: 60,
  },
  {
    id: "tcole-ccp-02",
    rankTrack: "tcole_proficiency",
    domain: "code_of_criminal_procedure",
    difficulty: "core",
    citation: "Texas CCP Art. 15.17 (Duties of Arresting Officer and Magistrate)",
    prompt:
      "After making a custodial arrest in Texas, within what maximum statutory timeframe must the arrested person be taken before a magistrate without unnecessary delay under Texas CCP Art. 15.17(a)?",
    choices: [
      "Not later than 24 hours after arrest for all offenses",
      "Not later than 48 hours after the person is arrested",
      "Not later than 72 hours after booking",
      "Within 5 business days excluding weekends",
    ],
    correctIndex: 1,
    rationale:
      "Texas CCP Art. 15.17(a) mandates that the person making the arrest or having custody shall without unnecessary delay, but not later than 48 hours after the person is arrested, take the person before a magistrate for statutory warnings and bail determination.",
    estimatedSeconds: 60,
  },
  {
    id: "tcole-con-03",
    rankTrack: "tcole_proficiency",
    domain: "constitutional_law",
    difficulty: "core",
    citation: "Terry v. Ohio, 392 U.S. 1 (1968)",
    prompt:
      "During an investigative detention based on reasonable suspicion of a recent armed robbery, what legal standard must an officer articulate to conduct a limited pat-down (frisk) of the suspect's outer clothing?",
    choices: [
      "Probable cause that the suspect possesses illegal narcotics.",
      "Specific and articulable facts supporting reasonable suspicion that the detained individual is armed and presently dangerous.",
      "Routine department custom on every nighttime field contact.",
      "Written consent signed by the suspect prior to touching outer garments.",
    ],
    correctIndex: 1,
    rationale:
      "Under Terry v. Ohio, an investigative stop requires reasonable suspicion of criminal activity, and a frisk is a separate intrusion requiring reasonable suspicion that the person is armed and presently dangerous. Its scope is strictly limited to detecting weapons.",
    estimatedSeconds: 65,
  },
  {
    id: "tcole-uof-04",
    rankTrack: "tcole_proficiency",
    domain: "use_of_force",
    difficulty: "core",
    citation: "Graham v. Connor, 490 U.S. 386 (1989)",
    prompt:
      "Under Graham v. Connor, courts judge a peace officer's use of non-deadly force under the Fourth Amendment's 'objective reasonableness' standard. Which three core factors are central to the Graham totality-of-circumstances test?",
    choices: [
      "Officer's subjective intent, suspect's criminal record, and media scrutiny.",
      "Severity of the crime at issue, whether the suspect poses an immediate threat to the safety of officers or others, and whether the suspect is actively resisting arrest or attempting to evade by flight.",
      "Size of the agency, time of day, and availability of supervisors on scene.",
      "Whether a supervisor pre-approved force, suspect's age, and distance to the nearest hospital.",
    ],
    correctIndex: 1,
    rationale:
      "Graham v. Connor establishes objective reasonableness judged from the perspective of a reasonable officer on scene (not 20/20 hindsight), weighing: (1) severity of the crime, (2) immediate threat to officers or others, and (3) active resistance or flight.",
    estimatedSeconds: 65,
  },
  {
    id: "tcole-sup-05",
    rankTrack: "tcole_proficiency",
    domain: "supervision_leadership",
    difficulty: "core",
    citation: "Texas Health & Safety Code Ch. 573 (Emergency Detention)",
    prompt:
      "A peace officer encounters an individual in acute mental health crisis standing near a highway overpass expressing intent to jump. Under Texas Health & Safety Code § 573.001, when may the officer take the person into emergency detention without a warrant?",
    choices: [
      "Only after a psychiatrist signs a court order.",
      "When the officer has reason to believe the person has a mental illness and, because of that mental illness, there is a substantial risk of serious harm to the person or others unless immediately restrained, and there is no time to obtain a warrant.",
      "Only if the person also commits a Class B misdemeanor or higher offense.",
      "Emergency detention without a warrant is prohibited in Texas.",
    ],
    correctIndex: 1,
    rationale:
      "Texas Health & Safety Code § 573.001 authorizes peace officers to take a person into emergency detention without a warrant when the officer believes the person has a mental illness, poses a substantial risk of serious harm to self or others unless immediately restrained, and lacks time to obtain a warrant — followed by immediate transport to an appropriate inpatient mental health facility and filing the Notification of Emergency Detention.",
    estimatedSeconds: 70,
  },
];

export const ORAL_BOARD_SCENARIOS: OralBoardScenario[] = [
  {
    id: "ob-sgt-01",
    rankTrack: "sergeant",
    title: "Barricaded Domestic Suspect & Escalating Officer Tension",
    agencyContext: "Classen-Buck Regional Patrol — Night Shift Sector 3",
    timeLimitMinutes: 8,
    briefing:
      "You are the newly promoted Night Shift Patrol Sergeant. Two officers respond to a domestic disturbance at an apartment complex. On arrival, the male suspect retreats inside with a kitchen knife; the female complainant is safely outside with minor bruising. One veteran officer wants to kick the door immediately to make a CCP Art. 14.03(a)(4) family violence arrest, while a rookie officer looks rattled and has his duty weapon drawn toward a shared hallway.",
    complicatingFactors: [
      "No other occupants are confirmed inside the apartment; the victim is safely outside.",
      "A neighbor is filming from the second-floor balcony yelling at officers.",
      "The veteran officer challenges your authority on the radio, saying 'We always go in on DV calls.'",
    ],
    rubric: [
      {
        id: "ob-sgt-01-cmd",
        category: "command_presence",
        categoryLabel: "Command Presence",
        criterion: "Immediately assumes tactical command over radio/scene, stops premature dynamic entry, and reassigns officers to calm perimeter roles.",
        points: 20,
      },
      {
        id: "ob-sgt-01-pol",
        category: "policy_citation",
        categoryLabel: "Policy & Statutory Citation",
        criterion: "Distinguishes CCP Art. 14.03(a)(4) probable cause from Fourth Amendment Payton/exigency limits for warrantless home entry when victim is already safe.",
        points: 20,
      },
      {
        id: "ob-sgt-01-saf",
        category: "officer_safety",
        categoryLabel: "Officer & Public Safety",
        criterion: "Establishes inner/outer containment, verifies muzzle discipline/crossfire in the shared hallway, clears adjacent apartments, and stages EMS/less-lethal.",
        points: 20,
      },
      {
        id: "ob-sgt-01-deesc",
        category: "de_escalation",
        categoryLabel: "De-escalation & Procedural Justice",
        criterion: "Uses time, distance, and shielding; requests Crisis Negotiation / CIT resources; respects bystander's First Amendment right to record from a safe distance.",
        points: 20,
      },
      {
        id: "ob-sgt-01-doc",
        category: "documentation",
        categoryLabel: "Documentation & Follow-Through",
        criterion: "Notifies Watch Commander, secures warrant if entry needed, addresses veteran officer's insubordination privately post-incident with BWC review.",
        points: 20,
      },
    ],
    modelResponseOutline: [
      "1. Slow the tempo: assert clear command on scene and halt any forced entry — with the victim safely outside, there is no immediate life-safety exigency justifying a forced entry against an armed barricaded subject.",
      "2. Life safety & containment: correct the rookie's muzzle/crossfire calmly, set hard cover perimeter, evacuate adjacent units if needed, stage EMS and less-lethal options.",
      "3. Legal & tactical plan: obtain an arrest warrant (Payton compliance) and request CIT/crisis negotiators; allow the balcony bystander to record as long as they remain outside the safe perimeter.",
      "4. Supervisory accountability: brief the Watch Commander, verify victim medical care & MOEP/victim notice forms, and hold a private documented coaching/accountability debrief with the veteran officer after the scene clears.",
    ],
  },
  {
    id: "ob-sgt-02",
    rankTrack: "sergeant",
    title: "BWC Failure & Suspected Excessive Force Report",
    agencyContext: "Lubbock PD Patrol — Weekend Entertainment District",
    timeLimitMinutes: 8,
    briefing:
      "After a bar-closing scuffle, a handcuffed suspect complains of a broken wrist and alleges an officer slammed him onto the trunk after he was already compliant. When you arrive to conduct the mandatory supervisor use-of-force inquiry, the primary officer admits his body-worn camera was never activated during the arrest.",
    complicatingFactors: [
      "Two bar patrons claim they recorded the takedown on their phones and are refusing to hand phones over.",
      "The suspect is intoxicated and loudly demanding a Sergeant's badge number.",
      "A second officer on scene had a working BWC and appears hesitant to describe what happened.",
    ],
    rubric: [
      {
        id: "ob-sgt-02-cmd",
        category: "command_presence",
        categoryLabel: "Command Presence",
        criterion: "Takes immediate neutral supervisory control, separates involved officers to preserve independent recollection, and maintains calm professionalism with the complainant.",
        points: 20,
      },
      {
        id: "ob-sgt-02-pol",
        category: "policy_citation",
        categoryLabel: "Policy & Statutory Citation",
        criterion: "Cites BWC policy violation, CCP Art. 2.1387 duty to intervene/report, and Fourth Amendment limits against seizing citizen cell phones without consent/warrant.",
        points: 20,
      },
      {
        id: "ob-sgt-02-saf",
        category: "officer_safety",
        categoryLabel: "Officer & Public Safety",
        criterion: "Summons EMS immediately to evaluate the suspect's wrist injury and photographs visible injuries/lack of injuries before transport.",
        points: 20,
      },
      {
        id: "ob-sgt-02-deesc",
        category: "de_escalation",
        categoryLabel: "De-escalation & Procedural Justice",
        criterion: "Provides badge/name transparently, explains the formal written complaint process (TX Gov't Code Ch. 614), and respectfully requests voluntary witness video upload.",
        points: 20,
      },
      {
        id: "ob-sgt-02-doc",
        category: "documentation",
        categoryLabel: "Documentation & Follow-Through",
        criterion: "Locks/tags all available BWC & dashcam video immediately, canvases bar CCTV, notifies Watch Commander/IA, and completes impartial Use-of-Force packet.",
        points: 20,
      },
    ],
    modelResponseOutline: [
      "1. Medical care first: request EMS for the suspect's wrist complaint and document injuries on your own active BWC.",
      "2. Evidence preservation: verify all other BWC/in-car videos are tagged immediately, canvas surrounding business surveillance, and ask witnesses voluntarily to share video via evidence portal (never unlawfully seize their phones).",
      "3. Integrity & statutory compliance: notify Watch Commander and Internal Affairs immediately; note the BWC activation failure and evaluate the witness officer's actions under CCP Art. 2.1387.",
      "4. Transparency & Ch. 614: provide your name/ID and agency complaint information professionally, ensuring complete, unbiased documentation.",
    ],
  },
  {
    id: "ob-lt-01",
    rankTrack: "lieutenant",
    title: "Multi-Jurisdiction Active Threat & Media Pressure",
    agencyContext: "CLEAT Command Assessment — Regional Retail Corridor",
    timeLimitMinutes: 10,
    briefing:
      "You are the on-duty Watch Commander when shots are fired inside a busy regional shopping center bordering two jurisdictions. Three patrol units are already inside pursuing a lone gunman; EMS is staging two blocks away; the Police Chief is 25 minutes out; and local news crews are arriving near the south entrance while parents rush the perimeter.",
    complicatingFactors: [
      "Mutual-aid county deputies are self-deploying on a different radio channel without checking into Unified Command.",
      "Unverified social media posts claim a second shooter is at a nearby high school.",
      "A city councilmember calls your cell phone asking for casualty counts.",
    ],
    rubric: [
      {
        id: "ob-lt-01-cmd",
        category: "command_presence",
        categoryLabel: "Command Presence",
        criterion: "Establishes Incident Command Post (ICP) & Unified Command with Fire/EMS and mutual-aid agency under NIMS/ICS, assigning clear tactical, perimeter, and reunification leads.",
        points: 20,
      },
      {
        id: "ob-lt-01-pol",
        category: "policy_citation",
        categoryLabel: "Policy & Statutory Citation",
        criterion: "Applies NIMS/ICS span-of-control (3–7), Rescue Task Force (RTF) warm-zone entry protocols, and PIO release controls.",
        points: 20,
      },
      {
        id: "ob-lt-01-saf",
        category: "officer_safety",
        categoryLabel: "Officer & Public Safety",
        criterion: "Eliminates self-deployment via interoperable mutual-aid patch channel, tracks personnel accountability, and deploys dedicated rapid verification unit to the high school rumor.",
        points: 20,
      },
      {
        id: "ob-lt-01-deesc",
        category: "de_escalation",
        categoryLabel: "De-escalation & Procedural Justice",
        criterion: "Sets up a safe, clearly communicated Family Reunification Center away from the hot zone and coordinates controlled PIO updates to quell panic.",
        points: 20,
      },
      {
        id: "ob-lt-01-doc",
        category: "documentation",
        categoryLabel: "Documentation & Follow-Through",
        criterion: "Maintains command log, directs councilmember courteously to official Executive/PIO briefing channel, prepares formal transfer-of-command brief for the Chief, and plans crime-scene preservation.",
        points: 20,
      },
    ],
    modelResponseOutline: [
      "1. Establish ICS/Unified Command immediately: designate ICP outside the threat zone, pull Fire/EMS and Sheriff supervisor into Unified Command, and consolidate agencies onto a single interoperable tactical patch.",
      "2. Stop the killing & stop the dying: keep contact teams focused on neutralizing the threat while standing up armed Rescue Task Forces (RTFs) to extract wounded from warm zones.",
      "3. Control chaos & rumors: halt self-deployment via staging manager, dispatch a dedicated supervisor + two units to verify the high school rumor, and open a staffed Family Reunification Center.",
      "4. Executive & public communications: route elected official inquiries through PIO/Chief protocol without releasing unconfirmed casualty figures, and prepare a crisp ICS-201 transfer brief.",
    ],
  },
  {
    id: "ob-det-01",
    rankTrack: "detective",
    title: "Tainted Witness Identification & Cell-Site Exigency Call",
    agencyContext: "AACOG Regional Criminal Investigations — Aggravated Robbery Task Force",
    timeLimitMinutes: 8,
    briefing:
      "You inherit a high-profile convenience store armed robbery case 6 hours after the incident. A patrol officer inadvertently showed the store clerk a single driver's license photo of a local suspect on his MDT, and the clerk yelled 'That's him!' Meanwhile, a reliable informant calls saying the suspect is actively loading firearms to rob a second store tonight.",
    complicatingFactors: [
      "Defense counsel will aggressively move to suppress the suggestive single-photo ID.",
      "You need real-time cell-site location data quickly, raising CCP Art. 18B.322 / Carpenter warrant considerations.",
      "The patrol officer forgot to mention the single-photo showup in his initial incident report.",
    ],
    rubric: [
      {
        id: "ob-det-01-cmd",
        category: "command_presence",
        categoryLabel: "Command Presence",
        criterion: "Takes disciplined investigative lead, immediately separates independent corroboration tracks from the compromised ID, and briefs CID Sergeant.",
        points: 20,
      },
      {
        id: "ob-det-01-pol",
        category: "policy_citation",
        categoryLabel: "Policy & Statutory Citation",
        criterion: "Applies CCP Art. 38.20 eyewitness rules, Brady/Michael Morton Act disclosure duties regarding the suggestive showup, and Carpenter / Texas CCP Ch. 18B emergency ping + follow-up warrant rules.",
        points: 20,
      },
      {
        id: "ob-det-01-saf",
        category: "officer_safety",
        categoryLabel: "Officer & Public Safety",
        criterion: "Evaluates immediate life-safety threat of imminent armed robbery, coordinates tactical surveillance/apprehension plan, and warns area patrol units safely.",
        points: 20,
      },
      {
        id: "ob-det-01-deesc",
        category: "de_escalation",
        categoryLabel: "De-escalation & Procedural Justice",
        criterion: "Conducts ethical, non-coercive witness interviews and plans controlled vehicle/curtilage apprehension away from crowded retail customers.",
        points: 20,
      },
      {
        id: "ob-det-01-doc",
        category: "documentation",
        categoryLabel: "Documentation & Follow-Through",
        criterion: "Requires full supplemental documentation of the patrol officer's MDT photo display (zero cover-up), preserves store CCTV/forensics/independent witnesses, and files timely court-ordered warrant.",
        points: 20,
      },
    ],
    modelResponseOutline: [
      "1. Radical candor & Brady compliance: immediately instruct the patrol officer to write a truthful supplement documenting the single-photo MDT display; disclose it fully in the DA case file.",
      "2. Build independent probable cause: pull high-res store video, latent prints/DNA, getaway vehicle LPR hits, and conduct a clean CCP Art. 38.20 double-blind lineup with any other uncontaminated witnesses.",
      "3. Lawful exigency + warrant: corroborate the informant's imminent armed-robbery threat; if exigent emergency ping is invoked under Texas CCP Ch. 18B, apply immediately for the mandatory follow-up judicial order/warrant.",
      "4. Safe apprehension: coordinate SWAT/fugitive unit for a controlled takedown away from innocent bystanders.",
    ],
  },
  {
    id: "ob-tcole-01",
    rankTrack: "tcole_proficiency",
    title: "De-escalation & Mental Health Crisis on Residential Porch",
    agencyContext: "Classen-Buck Academy — TCOLE Proficiency Assessment",
    timeLimitMinutes: 7,
    briefing:
      "You respond alone (backup 4 minutes out) to a welfare check for a combat veteran experiencing an acute PTSD episode on his front porch. He is holding a baseball bat at his side, pacing rapidly, and shouting that someone broke into his backyard. His spouse is safely across the street waving you over.",
    complicatingFactors: [
      "The subject has not committed a violent offense against anyone and is on his own property.",
      "Sirens from approaching backup units are agitating the subject further.",
      "The spouse tells you he stopped taking prescribed medication two weeks ago.",
    ],
    rubric: [
      {
        id: "ob-tcole-01-cmd",
        category: "command_presence",
        categoryLabel: "Command Presence",
        criterion: "Arrives calmly without crowding the porch, tells backup to kill lights/sirens two blocks out, and designates one primary communicator.",
        points: 20,
      },
      {
        id: "ob-tcole-01-pol",
        category: "policy_citation",
        categoryLabel: "Policy & Statutory Citation",
        criterion: "Evaluates Texas Health & Safety Code § 573.001 Emergency Detention criteria accurately rather than forcing an unnecessary criminal arrest.",
        points: 20,
      },
      {
        id: "ob-tcole-01-saf",
        category: "officer_safety",
        categoryLabel: "Officer & Public Safety",
        criterion: "Maintains reaction gap and physical barrier/cover, confirms spouse stays across street, and plans less-lethal + lethal cover once backup arrives.",
        points: 20,
      },
      {
        id: "ob-tcole-01-deesc",
        category: "de_escalation",
        categoryLabel: "De-escalation & Procedural Justice",
        criterion: "Applies active listening, slow low-tone voice, validates fear without validating hallucinations, offers voluntary options, and requests CIT/Mobile Crisis Outreach Team.",
        points: 20,
      },
      {
        id: "ob-tcole-01-doc",
        category: "documentation",
        categoryLabel: "Documentation & Follow-Through",
        criterion: "Completes Notification of Emergency Detention (if involuntary criteria met) or voluntary hospital warm handoff, plus complete CIT incident documentation.",
        points: 20,
      },
    ],
    modelResponseOutline: [
      "1. Tactical patience & reduced stimulus: park offset with cover, have responding backup shut down lights and sirens before arrival, and establish a single calm voice.",
      "2. Safety & separation: keep the spouse safely across the street, maintain distance from the baseball bat, and have backup stage less-lethal discreetly out of sight.",
      "3. CIT de-escalation: introduce yourself calmly, build rapport, slow the conversation, and invite him to set the bat down so you can help make sure his yard is safe and connect him with care.",
      "4. Statutory disposition: pursue voluntary care first; if imminent substantial risk of serious harm to self/others develops, execute a lawful Texas Health & Safety Code § 573.001 emergency detention and transport to an appropriate facility.",
    ],
  },
];

export function getRankTrackMeta(track: string): RankTrackMeta {
  return RANK_TRACKS.find((t) => t.id === track) ?? RANK_TRACKS[0];
}

export function isValidRankTrack(track: unknown): track is RankTrack {
  return (
    track === "sergeant" ||
    track === "lieutenant" ||
    track === "detective" ||
    track === "tcole_proficiency"
  );
}

export function isValidPromoDomain(domain: unknown): domain is PromoDomain {
  return (
    domain === "texas_penal_code" ||
    domain === "code_of_criminal_procedure" ||
    domain === "constitutional_law" ||
    domain === "supervision_leadership" ||
    domain === "use_of_force"
  );
}
