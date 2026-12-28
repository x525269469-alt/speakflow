"""Small, local, turn-specific style instructions for Alex. No model weights or fetching."""
import json
import re
from pathlib import Path
CARD = json.loads((Path(__file__).resolve().parent / 'characters' / 'Alex.json').read_text(encoding='utf-8-sig'))
if CARD.get('id') != 'alex' or len(CARD['controls']) != 5 or len(CARD['scenes']) != 9:
    raise ValueError('请检查 characters/Alex.json 的角色编号、五档语气和场景表。')
SUPPORT = re.compile((r"\b(nervous|anxious|scared|stressed|upset|embarrassed|overwhelmed|depressed|sad|"
    r"not okay|i give up|i'?m lost|i am lost|no idea|too hard|feel (?:bad|stupid)|"
    r"(?:my )?english (?:is|sounds) (?:bad|terrible|awful|poor)|"
    r"please repeat|say (?:it|that) again|slow(?:er| down)|help me|need help|"
    r"don'?t (?:understand|know)|can'?t (?:understand|say)|how do (?:i|you) say)\b"
    r"|紧张|没听懂|不会说|听不懂|说慢|重复一下|焦虑|难过|沮丧|别笑|很差|帮帮我|怎么说|不开心|不敢说"), re.I)
STOP = re.compile((r"别(?:再)?(?:吐槽|开玩笑|调侃|挖苦)|认真点|不要开玩笑|别毒舌|"
                  r"\b(?:stop (?:teasing|roasting|joking)|no (?:more )?(?:jokes?|sarcasm)|be serious|don't make fun of me)\b"), re.I)
BYE = re.compile('\\b(?:good ?bye|bye|see you(?: later)?|have a (?:nice|great|good) day|good night|i have to go)\\b|再见|结束练习', re.I)
RECAST = re.compile('\\b(?:two|three|four) (?:coffee|tea|cup|latte)\\b', re.I)


def tone(x):
    requested = max(0, min(4, int(x.get('spice', 3))))
    intensity = min(requested, [1, 2, 4, 4][int(x['level'])])
    lines = [str(m.get('text', '')).lower().replace('’', "'") for m in x.get('history', [])[-12:] if m.get('role') == 'me']
    text = lines[-1] if lines else ''
    if x.get('quiet') or STOP.search(text):
        return (0, 'quiet')
    if BYE.search(text):
        return (0, 'farewell')
    if RECAST.search(text):
        return (0, 'recast')
    if x.get('supported') or SUPPORT.search(text):
        return (0, 'support')
    if len(lines) > 1 and SUPPORT.search(lines[-2]):
        return (0, 'ease')
    # Space out jokes. The round count is based on learner turns, not message length.
    n = x.get('round', len(lines))
    if type(n) != int or n <= 0:
        n = 1
    if intensity and n % [1, 4, 3, 2, 5][intensity] not in ((1, 3, 4) if intensity == 4 else (1,)):
        return (0, 'pause')
    return (intensity, 'regular')


def guidance(x):
    strength, reason = tone(x)
    base = 'Alex, NPC. ' + CARD['controls'][strength][1]
    if not strength:
        detail = {'quiet': 'Respect the request for a serious tone. Continue the scene calmly.', 'support': 'Give reassurance first and offer one easy next step. Do not grade the person.', 'ease': 'Keep this follow-up simple and patient.', 'recast': 'Repeat the corrected noun naturally, preserving the number and meaning, then continue.', 'farewell': 'Respond politely. Distinguish actual farewells from questions about farewells.', 'pause': 'Use one ordinary role-appropriate line here, without a punchline.'}.get(reason, 'Stay sincere and brief.')
        return base + ' ' + detail + ' Keep feedback literal. Do not tease the learner.'
    n = int(x.get('round', 1) or 1)
    techniques = CARD['techniques']
    result = ' '.join([CARD['style'], CARD['personaLimit'], base, techniques[n // 2 % len(techniques)]])
    # At most one matching style example. It is never a conversation fact.
    i = x.get('scene')
    if x.get('mode') == 1:
        i = 8
    if x.get('mode') == 3 or x.get('swapped') or type(i) != int or (not 0 <= i < 9):
        return result
    if strength < 3:
        return result
    recent = ' '.join((str(m.get('text', '')) for m in x.get('history', [])[-4:] if m.get('role') == 'me'))
    if not re.search(CARD['triggers'][i], recent, re.I):
        return result
    _, cue, line = CARD['scenes'][i]
    if strength == 4 and i in (0, 5):
        line = CARD['examples'][0 if i == 0 else 1]['lines'][strength][0]
    if any((line.lower() in str(m.get('text', '')).lower() for m in x.get('history', []))):
        return result
    return result + ' Style reference only, never copy or infer facts: ' + cue + ' -> ' + line
