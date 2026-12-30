"""What Vercel runs each week. It has no web address, so only Vercel can start it.

To run it by hand online:
    vercel schedules invoke bank.weekly-update
"""

from vercel.schedules import Cron, schedule

import weekly_sync


@schedule(cron=Cron(minute=0, hour=6, day_of_week=1), name="weekly-update", timezone="UTC")
def weekly_update():
    # Raising makes Vercel's own history show the run as failed too
    if weekly_sync.main():
        raise RuntimeError("The weekly update failed. The cause is on the Service status page.")
