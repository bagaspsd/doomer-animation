# Beats: Almost History - Titanic Head-On
#
# One line per beat:   - <label> @ <anchor> [key=value ...]  -- free note
# anchor: seconds (12.5) | "word" (first time it is said) | "word"#2 (third time) | i:120 (word index in words.json)
# labels: hook setup escalation reaction gag payoff button insert   (anything else is kept as a plain label)
# keys:   set=<set id from story.json> mood=tense|calm|panic|funny|awe  size=wide|medium|close|insert  cast=fabio,boss
#         recipe=<camera recipe>  text="HUD text"  hold=<seconds>
# A beat runs until the next one starts (or the end of the voice).

- hook       @ "He"          set=ext    mood=tense  size=wide    cast=fabio            -- bow POV: mountain of ice dead ahead
- setup      @ "instead"     set=bridge mood=tense  size=close   cast=fabio            -- he steers straight into it
- setup      @ "Wait"        set=ext    mood=funny  size=wide                          -- "in our timeline" the real ship swerves
- escalation @ "In"#0        set=bridge mood=panic  size=medium  cast=fabio,lookout,boss -- 1912: crew spots it, slams the wheel
- escalation @ "sliced"      set=under  mood=panic  size=close                         -- ice slices the hull
- payoff     @ "later"       set=ext    mood=awe    size=wide                          -- three hours later she is gone
- insert     @ "Now"         set=cut    mood=funny  size=medium  text="REWIND"        -- flip the clock: the glitch
- setup      @ "What"        set=bridge mood=tense  size=medium  cast=fabio            -- what if the captain never turned
- escalation @ "Here"        set=cut    mood=calm   size=wide                          -- why it works: 16 watertight cells
- escalation @ "Swerving"    set=cut    mood=panic  size=medium                        -- swerving scrapes six cells
- gag        @ "But"         set=cut    mood=funny  size=medium                        -- head-on only crushes the first two
- escalation @ "In"#1        set=ext    mood=panic  size=wide    cast=fabio,lookout    -- the crash
- reaction   @ "flies"       set=deck   mood=funny  size=medium  cast=crew,lookout     -- the crew flies across the deck
- gag        @ "folds"       set=ext    mood=funny  size=close                         -- nose folds like a tin can
- button     @ "then"        set=deck   mood=calm   size=close   cast=fabio            -- and then nothing
- payoff     @ "1500"        set=payoff mood=awe    size=wide    cast=fabio,boss       -- 1500 people survive
- button     @ "safety"      set=payoff mood=awe    size=wide                          -- safety laws never even written
