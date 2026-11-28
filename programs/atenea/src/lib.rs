use anchor_lang::prelude::*;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod atenea {
    use super::*;

    pub fn readiness(_ctx: Context<Readiness>) -> Result<()> {
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Readiness {}
