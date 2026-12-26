------------------------------- MODULE Lease -------------------------------
(* One job, and handlers that work on it: which of them may end it, and how   *)
(* often its rows are saved. README.md says what is in it and what is not.    *)
EXTENDS Naturals

CONSTANTS
  Handlers,   \* A slot in which one run of the handler works. Two are two workers, or one worker whose handler goes on after its timeout.
  Most,       \* How often a job is tried.
  Laters,     \* How often the handlers say `later`.
  Replays,    \* How often a person replays the job.
  CheckTurn,  \* Only the last turn may end the job.
  CheckState, \* Only a job that runs can end.
  RowLock,    \* A row that somebody is changing waits for them, or is passed.
  OneCommit   \* The rows and the end are saved in one transaction.

VARIABLES
  state, attempt, turn, lease, \* The row of the job, as it is committed.
  lock,     \* Which handlers have changed the row, and not committed yet.
  pc, mine, \* What each handler does, and the turn that it was given.
  rows,     \* How often the rows of the handler were saved.
  robbed,   \* Whether somebody ended the job of another, whose lease was good.
  laters, replays

vars ==
  <<state, attempt, turn, lease, lock, pc, mine, rows, robbed, laters, replays>>

row == <<state, attempt, turn, lease>>

Init ==
  /\ state = "WAITING"
  /\ attempt = 0
  /\ turn = 0
  /\ lease = "none"
  /\ lock = {}
  /\ pc = [h \in Handlers |-> "idle"]
  /\ mine = [h \in Handlers |-> 0]
  /\ rows = 0
  /\ robbed = FALSE
  /\ laters = 0
  /\ replays = 0

IsFree == RowLock => lock = {}

(* What `end` asks in its where. *)
MayEnd(h) ==
  /\ CheckTurn => turn = mine[h]
  /\ CheckState => state = "RUNNING"

(* The holder is whoever has the last turn, while the lease is good. *)
Robs(h) == state = "RUNNING" /\ lease = "good" /\ turn # mine[h]

----------------------------------------------------------------------------
(* The store. *)

Lease ==
  /\ state = "WAITING"
  /\ IsFree
  /\ state' = "RUNNING"
  /\ attempt' = attempt + 1
  /\ turn' = turn + 1
  /\ lease' = "good"

Take(h) ==
  /\ pc[h] = "idle"
  /\ Lease
  /\ pc' = [pc EXCEPT ![h] = "working"]
  /\ mine' = [mine EXCEPT ![h] = turn + 1]
  /\ UNCHANGED <<lock, rows, robbed, laters, replays>>

(* The job was taken, and the answer never arrived: nobody works on it. *)
TakeUnheard ==
  /\ Lease
  /\ UNCHANGED <<lock, pc, mine, rows, robbed, laters, replays>>

(* At any moment, so every length of a lease and every slow handler is in it. *)
Expire ==
  /\ state = "RUNNING"
  /\ lease = "good"
  /\ lease' = "over"
  /\ UNCHANGED <<state, attempt, turn, lock, pc, mine, rows, robbed, laters, replays>>

FreeLost ==
  /\ state = "RUNNING"
  /\ lease = "over"
  /\ IsFree
  /\ state' = IF attempt >= Most THEN "STOPPED" ELSE "WAITING"
  /\ lease' = "none"
  /\ UNCHANGED <<attempt, turn, lock, pc, mine, rows, robbed, laters, replays>>

Replay ==
  /\ state = "STOPPED"
  /\ replays < Replays
  /\ IsFree
  /\ state' = "WAITING"
  /\ attempt' = 0
  /\ replays' = replays + 1
  /\ UNCHANGED <<turn, lease, lock, pc, mine, rows, robbed, laters>>

----------------------------------------------------------------------------
(* A handler, and its worker. *)

(* `finish` ends the job first. If it may, its transaction is open, and the   *)
(* row is held. Without OneCommit the rows are saved at once, on their own.   *)
Begin(h) ==
  /\ pc[h] = "working"
  /\ IsFree
  /\ MayEnd(h)
  /\ pc' = [pc EXCEPT ![h] = "saving"]
  /\ lock' = lock \cup {h}
  /\ rows' = IF OneCommit THEN rows ELSE rows + 1
  /\ robbed' = (robbed \/ Robs(h))
  /\ UNCHANGED <<row, mine, laters, replays>>

(* After it, the handler goes on, may call `finish` again, and may fail,      *)
(* because it does not know whether the commit arrived.                       *)
Commit(h) ==
  /\ pc[h] = "saving"
  /\ pc' = [pc EXCEPT ![h] = "working"]
  /\ lock' = lock \ {h}
  /\ state' = "DONE"
  /\ lease' = "none"
  /\ rows' = IF OneCommit THEN rows + 1 ELSE rows
  /\ UNCHANGED <<attempt, turn, mine, robbed, laters, replays>>

(* The try failed or took too long, and the handler may still go on.          *)
Fail(h) ==
  /\ pc[h] = "working"
  /\ IsFree
  /\ MayEnd(h)
  /\ state' = IF attempt >= Most THEN "STOPPED" ELSE "WAITING"
  /\ lease' = "none"
  /\ robbed' = (robbed \/ Robs(h))
  /\ UNCHANGED <<attempt, turn, lock, pc, mine, rows, laters, replays>>

SayLater(h) ==
  /\ pc[h] = "working"
  /\ laters < Laters
  /\ IsFree
  /\ MayEnd(h)
  /\ state' = "WAITING"
  /\ attempt' = IF attempt = 0 THEN 0 ELSE attempt - 1
  /\ lease' = "none"
  /\ laters' = laters + 1
  /\ robbed' = (robbed \/ Robs(h))
  /\ UNCHANGED <<turn, lock, pc, mine, rows, replays>>

(* The handler is over, or its machine is gone. An open transaction is undone. *)
Leave(h) ==
  /\ pc[h] # "idle"
  /\ pc' = [pc EXCEPT ![h] = "idle"]
  /\ mine' = [mine EXCEPT ![h] = 0]
  /\ lock' = lock \ {h}
  /\ UNCHANGED <<row, rows, robbed, laters, replays>>

----------------------------------------------------------------------------

Next ==
  \/ TakeUnheard \/ Expire \/ FreeLost \/ Replay
  \/ \E h \in Handlers :
       Take(h) \/ Begin(h) \/ Commit(h) \/ Fail(h) \/ SayLater(h) \/ Leave(h)

(* A lease runs out, somebody looks for work, and no handler goes on for ever. *)
Fairness ==
  /\ WF_vars(Expire)
  /\ WF_vars(FreeLost)
  /\ WF_vars(\E h \in Handlers : Take(h))
  /\ \A h \in Handlers : WF_vars(Leave(h))

Spec == Init /\ [][Next]_vars /\ Fairness

----------------------------------------------------------------------------

Types ==
  /\ state \in {"WAITING", "RUNNING", "DONE", "STOPPED"}
  /\ lease \in {"none", "good", "over"}
  /\ pc \in [Handlers -> {"idle", "working", "saving"}]
  /\ lock \subseteq Handlers

(* What `finish` saves is saved once. *)
Once == rows <= 1

(* The rows are there exactly when the job is done. *)
Together == (rows > 0) <=> (state = "DONE")

(* While a lease is good, nobody else ends the job. *)
NotRobbed == ~robbed

(* A job is never given up before its last try. *)
NotGivenUp == state = "STOPPED" => attempt >= Most

(* No job is forgotten, whoever dies. *)
Ends == <>[](state \in {"DONE", "STOPPED"})
=============================================================================
