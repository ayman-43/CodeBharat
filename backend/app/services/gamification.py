from datetime import datetime, timezone
from typing import Dict

from sqlalchemy.orm import Session

from app.models import GamificationProfile, XpEvent


def award_xp(db: Session, student_id: str, event_type: str, points: int, reason: str, badge_name: str = "") -> Dict:
    """
    Awards engagement XP, levels, streaks, and badges.
    IMPORTANT: This NEVER modifies verified technical skill proficiency scores.
    """
    gp = db.query(GamificationProfile).filter(GamificationProfile.student_id == student_id).first()
    if not gp:
        gp = GamificationProfile(student_id=student_id, xp=0, level=1, streak_days=1, badges=[])
        db.add(gp)
        db.flush()

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if gp.last_active_date != today:
        if gp.last_active_date:
            gp.streak_days += 1
        gp.last_active_date = today

    gp.xp += max(0, int(points))
    gp.level = 1 + gp.xp // 250

    badges = list(gp.badges or [])
    if badge_name and badge_name not in [b.get("name") for b in badges]:
        badges.append({"name": badge_name, "earned_at": today, "reason": reason})
        gp.badges = badges

    db.add(XpEvent(student_id=student_id, event_type=event_type, points=points, reason=reason))
    db.commit()
    db.refresh(gp)
    return {
        "xp": gp.xp,
        "level": gp.level,
        "streak_days": gp.streak_days,
        "badges": gp.badges,
    }
