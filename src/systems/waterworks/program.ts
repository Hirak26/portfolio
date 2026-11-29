// The control program of the lift station at the Water Gardens: its tag
// table, and its ladder logic as text. Twenty-five rungs in five routines,
// doing what a duplex pump station's controller does: start and stop on
// level, share the work between two pumps, notice a pump that does not
// answer, fall back on a float switch when the level transmitter fails, rake
// the bar screen, and tell someone.
//
// Tags are named as instruments are on a drawing: LT is a level transmitter,
// LSHH a high-high level switch, LDSH a high differential-level switch,
// P a pump, M a motor.

import { compile, type TagDef } from './ladder';

type Row = [name: string, type: TagDef['type'], role: TagDef['role'], about: string, initial?: number | boolean];

const rows: Row[] = [
  // From the plant's instruments.
  ['LT101', 'REAL', 'input', 'Wet well level, metres'],
  ['LSHH101', 'BOOL', 'input', 'High-level float switch is up'],
  ['P101_AUX', 'BOOL', 'input', 'Pump 1 contactor has closed'],
  ['P102_AUX', 'BOOL', 'input', 'Pump 2 contactor has closed'],
  ['LDSH201', 'BOOL', 'input', 'Bar screen is blinding: water stands higher before it than behind'],
  // From the operator's panel.
  ['P101_AUTO', 'BOOL', 'input', 'Pump 1 selector is in Auto', true],
  ['P101_HAND', 'BOOL', 'input', 'Pump 1 selector is in Hand'],
  ['P102_AUTO', 'BOOL', 'input', 'Pump 2 selector is in Auto', true],
  ['P102_HAND', 'BOOL', 'input', 'Pump 2 selector is in Hand'],
  ['ACK_PB', 'BOOL', 'input', 'Acknowledge button is pressed'],
  ['RESET_PB', 'BOOL', 'input', 'Reset button is pressed'],
  // To the plant.
  ['P101_RUN', 'BOOL', 'output', 'Pump 1 run command'],
  ['P102_RUN', 'BOOL', 'output', 'Pump 2 run command'],
  ['M201_RUN', 'BOOL', 'output', 'Bar screen rake motor'],
  ['HORN', 'BOOL', 'output', 'Alarm horn'],
  ['CALLOUT', 'BOOL', 'output', 'Telemetry is calling the operator on duty'],
  // Set by the engineer.
  ['SP_STOP', 'REAL', 'setpoint', 'Level at which the pumps stop, metres', 0.8],
  ['SP_LEAD', 'REAL', 'setpoint', 'Level at which the lead pump starts, metres', 2.0],
  ['SP_LAG', 'REAL', 'setpoint', 'Level at which the lag pump joins, metres', 2.6],
  ['SP_CUT', 'REAL', 'setpoint', 'Level below which no pump may run, metres', 0.5],
  // The program's own memory.
  ['LEAD_CALL', 'BOOL', 'memory', 'The well wants one pump'],
  ['LAG_CALL', 'BOOL', 'memory', 'The well wants both pumps'],
  ['LO_CUT', 'BOOL', 'memory', 'Dry-run cutout: the well is too low to pump'],
  ['ALM_HI', 'BOOL', 'memory', 'High level alarm'],
  ['BKUP_RUN', 'BOOL', 'memory', 'Pumping on the float switch alone'],
  ['LT_FLT', 'BOOL', 'memory', 'Level transmitter fault: it disagrees with the float'],
  ['ALT_OS', 'BOOL', 'memory', 'One-shot storage for the duty change', true],
  ['ALT_PLS', 'BOOL', 'memory', 'A pump-down has just ended'],
  ['P2_LEAD', 'BOOL', 'memory', 'Pump 2 leads; otherwise pump 1 does'],
  ['P101_AVL', 'BOOL', 'memory', 'Pump 1 is available'],
  ['P102_AVL', 'BOOL', 'memory', 'Pump 2 is available'],
  ['P101_CALL', 'BOOL', 'memory', 'Pump 1 is wanted'],
  ['P102_CALL', 'BOOL', 'memory', 'Pump 2 is wanted'],
  ['P101_FLT', 'BOOL', 'memory', 'Pump 1 failed to start'],
  ['P102_FLT', 'BOOL', 'memory', 'Pump 2 failed to start'],
  ['UNACK', 'BOOL', 'memory', 'An alarm nobody has acknowledged'],
  ['OS_HI', 'BOOL', 'memory', 'One-shot storage: high level'],
  ['OS_F1', 'BOOL', 'memory', 'One-shot storage: pump 1 fault'],
  ['OS_F2', 'BOOL', 'memory', 'One-shot storage: pump 2 fault'],
  ['OS_LT', 'BOOL', 'memory', 'One-shot storage: transmitter fault'],
  ['T_HH', 'TIMER', 'memory', 'The float must hold this long before it is believed'],
  ['T_BKUP', 'TIMER', 'memory', 'How long to keep pumping after the float drops'],
  ['T_FTS1', 'TIMER', 'memory', 'How long pump 1 is given to answer'],
  ['T_FTS2', 'TIMER', 'memory', 'How long pump 2 is given to answer'],
  ['T_RK_RUN', 'TIMER', 'memory', 'How long the rake runs'],
  ['T_RK_INT', 'TIMER', 'memory', 'The longest the screen goes unraked'],
  ['T_CALL', 'TIMER', 'memory', 'How long an alarm may go unacknowledged before the callout'],
];

export const TAGS: readonly TagDef[] = rows.map(([name, type, role, about, initial]) => ({ name, type, role, about, ...(initial === undefined ? {} : { initial }) }));

/** Tags whose every change belongs in the station's log of events. The rest are working memory. */
export const LOGGED: Readonly<Record<string, [on: string, off: string]>> = {
  P101_RUN: ['Pump 1 told to run', 'Pump 1 told to stop'],
  P102_RUN: ['Pump 2 told to run', 'Pump 2 told to stop'],
  LAG_CALL: ['One pump is not enough: both called', 'Both pumps released'],
  P2_LEAD: ['Duty changed: pump 2 leads next', 'Duty changed: pump 1 leads next'],
  P101_FLT: ['Pump 1 did not answer: FAULT latched', 'Pump 1 fault reset'],
  P102_FLT: ['Pump 2 did not answer: FAULT latched', 'Pump 2 fault reset'],
  ALM_HI: ['HIGH LEVEL: the float switch is up', 'High level cleared'],
  BKUP_RUN: ['Pumping on the float switch alone', 'Float backup ended'],
  LT_FLT: ['LEVEL TRANSMITTER FAULT: it disagrees with the float', 'Transmitter fault reset'],
  LO_CUT: ['Dry-run cutout: well too low to pump by hand', 'Dry-run cutout cleared'],
  M201_RUN: ['Rake started', 'Rake stopped'],
  HORN: ['Horn sounding', 'Horn silenced'],
  CALLOUT: ['Nobody acknowledged: calling the operator on duty', 'Callout ended'],
};

export const SOURCE = `
ROUTINE Level | Deciding when to pump

// Lead call. Starts when the well reaches the lead-start level, then holds itself in until the well is pumped down to the stop level.
[GEQ(LT101, SP_LEAD), XIC(LEAD_CALL)] GRT(LT101, SP_STOP) OTE(LEAD_CALL);

// Lag call. If one pump cannot hold the well and it climbs to the lag-start level, the second pump is called as well.
[GEQ(LT101, SP_LAG), XIC(LAG_CALL)] GRT(LT101, SP_STOP) OTE(LAG_CALL);

// Dry-run cutout. Below the cutout level no pump may be run by hand, until the well has refilled to the stop level.
[LES(LT101, SP_CUT), XIC(LO_CUT) LES(LT101, SP_STOP)] OTE(LO_CUT);

// High level. The float switch must stay up for two seconds, so that a wave does not raise the alarm.
XIC(LSHH101) TON(T_HH, 2) XIC(T_HH.DN) OTE(ALM_HI);

// Float backup. Whatever the transmitter says, a raised float calls every pump, and holds the call until the timer below ends it.
[XIC(ALM_HI), XIC(BKUP_RUN) XIO(T_BKUP.DN)] OTE(BKUP_RUN);

// Keep pumping for two minutes after the float drops, to draw the well well down.
XIC(BKUP_RUN) XIO(ALM_HI) TON(T_BKUP, 120);

// Instrument check. The float says the well is high while the transmitter says it is below the lag-start level. They cannot both be right. Latched until reset.
XIC(ALM_HI) LES(LT101, SP_LAG) OTL(LT_FLT);

ROUTINE Duty | Sharing the work between two pumps

// When a pump-down ends, give a pulse one scan long.
XIO(LEAD_CALL) ONS(ALT_OS) OTE(ALT_PLS);

// The pulse flips which pump leads next time, so that both wear evenly.
[XIC(ALT_PLS) XIO(P2_LEAD), XIO(ALT_PLS) XIC(P2_LEAD)] OTE(P2_LEAD);

// A pump is available if its selector is in Auto and it has not faulted.
XIC(P101_AUTO) XIO(P101_FLT) OTE(P101_AVL);

XIC(P102_AUTO) XIO(P102_FLT) OTE(P102_AVL);

// Pump 1 is wanted when it leads, when the other cannot lead, when both are needed, or on float backup.
[XIC(LEAD_CALL) XIO(P2_LEAD), XIC(LEAD_CALL) XIO(P102_AVL), XIC(LAG_CALL), XIC(BKUP_RUN)] OTE(P101_CALL);

// Pump 2, the same way round.
[XIC(LEAD_CALL) XIC(P2_LEAD), XIC(LEAD_CALL) XIO(P101_AVL), XIC(LAG_CALL), XIC(BKUP_RUN)] OTE(P102_CALL);

ROUTINE Pumps | Starting, stopping and protecting each pump

// Pump 1 runs in Auto when wanted, or in Hand unless the well is too low. Never while faulted.
[XIC(P101_AUTO) XIC(P101_CALL), XIC(P101_HAND) XIO(LO_CUT)] XIO(P101_FLT) OTE(P101_RUN);

// Told to run, but its contactor has not closed. After five seconds, call it failed and latch the fault.
XIC(P101_RUN) XIO(P101_AUX) TON(T_FTS1, 5) XIC(T_FTS1.DN) OTL(P101_FLT);

// Pump 2, the same.
[XIC(P102_AUTO) XIC(P102_CALL), XIC(P102_HAND) XIO(LO_CUT)] XIO(P102_FLT) OTE(P102_RUN);

XIC(P102_RUN) XIO(P102_AUX) TON(T_FTS2, 5) XIC(T_FTS2.DN) OTL(P102_FLT);

// The reset button clears latched faults. A pump that is still broken will fault again five seconds later.
XIC(RESET_PB) [OTU(P101_FLT), OTU(P102_FLT), OTU(LT_FLT)];

ROUTINE Screen | Raking the bar screen

// The rake starts when the screen is blinding, or when ten minutes have passed without a rake, and holds itself in until its run timer ends.
[XIC(LDSH201), XIC(T_RK_INT.DN), XIC(M201_RUN)] XIO(T_RK_RUN.DN) OTE(M201_RUN);

// One rake lasts forty seconds.
XIC(M201_RUN) TON(T_RK_RUN, 40);

// While the rake is idle, count toward the next one.
XIO(M201_RUN) TON(T_RK_INT, 600);

ROUTINE Alarms | Telling someone

// Each new alarm sets the unacknowledged flag, once.
[XIC(ALM_HI) ONS(OS_HI), XIC(P101_FLT) ONS(OS_F1), XIC(P102_FLT) ONS(OS_F2), XIC(LT_FLT) ONS(OS_LT)] OTL(UNACK);

// The acknowledge button silences the horn. It does not clear the alarm.
XIC(ACK_PB) OTU(UNACK);

XIC(UNACK) OTE(HORN);

// Nobody has acknowledged for ninety seconds: the telemetry unit calls the operator on duty.
XIC(UNACK) TON(T_CALL, 90) XIC(T_CALL.DN) OTE(CALLOUT);
`;

export const PROGRAM = compile(SOURCE, TAGS);
