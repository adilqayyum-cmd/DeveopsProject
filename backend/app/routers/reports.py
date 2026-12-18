from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.schemas import ReportOverview
from app.services.analytics import build_report_overview

router = APIRouter(prefix="/reports", tags=["Reports"], dependencies=[Depends(get_current_user)])


@router.get("/overview", response_model=ReportOverview)
def report_overview(
    days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
) -> ReportOverview:
    return build_report_overview(db, days)
