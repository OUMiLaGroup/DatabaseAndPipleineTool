"""add day/night columns to frames

CS4273_S3_Ticket 2: store a day/night tag and the brightness it was based on
for every image, so images can be filtered by time of day.

Revision ID: e5a7c19d3b42
Revises: e5b2d9c4a7f1
Create Date: 2026-11-12

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5a7c19d3b42'
down_revision: Union[str, Sequence[str], None] = 'e5b2d9c4a7f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('frames', sa.Column('time_of_day', sa.String(length=16), nullable=True))
    op.add_column('frames', sa.Column('brightness', sa.Float(), nullable=True))
    op.create_index('ix_frames_time_of_day', 'frames', ['time_of_day'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_frames_time_of_day', table_name='frames')
    op.drop_column('frames', 'brightness')
    op.drop_column('frames', 'time_of_day')
