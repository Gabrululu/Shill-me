use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_2022::spl_token_2022::{
        extension::{
            transfer_fee::{TransferFeeAmount, TransferFeeConfig},
            BaseStateWithExtensions, ExtensionType, StateWithExtensions,
        },
        state::{Account as RawTokenAccount, Mint as RawMint},
    },
    token_2022_extensions::transfer_fee as fee,
    token_interface::{Mint, Token2022, TokenAccount},
};

declare_id!("J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF");

#[program]
pub mod atenea {
    use super::*;

    pub fn initialize_pool(ctx: Context<InitializePool>, verifier: Pubkey) -> Result<()> {
        require!(verifier != Pubkey::default(), AteneaError::InvalidVerifier);
        let mint_info = ctx.accounts.mint.to_account_info();
        let bytes = mint_info.try_borrow_data()?;
        let mint = StateWithExtensions::<RawMint>::unpack(&bytes)?;
        require!(
            mint.get_extension_types()? == [ExtensionType::TransferFeeConfig],
            AteneaError::InvalidMint
        );
        let config = mint.get_extension::<TransferFeeConfig>()?;
        require!(
            Option::<Pubkey>::from(config.withdraw_withheld_authority)
                == Some(ctx.accounts.pool.key())
                && Option::<Pubkey>::from(config.transfer_fee_config_authority).is_none()
                && mint.base.mint_authority.is_none()
                && mint.base.freeze_authority.is_none()
                && u16::from(config.older_transfer_fee.transfer_fee_basis_points) <= 500
                && u16::from(config.newer_transfer_fee.transfer_fee_basis_points) <= 500,
            AteneaError::InvalidMint
        );
        ctx.accounts.pool.set_inner(Pool {
            authority: ctx.accounts.authority.key(),
            mint: ctx.accounts.mint.key(),
            treasury: ctx.accounts.treasury.key(),
            verifier,
            reserved: 0,
            total_swept: 0,
            total_paid: 0,
            paused: false,
            bump: ctx.bumps.pool,
        });
        Ok(())
    }

    pub fn sweep_fees<'info>(ctx: Context<'info, SweepFees<'info>>) -> Result<()> {
        let accounts = ctx.accounts;
        let before = accounts.treasury.amount;
        let mint = accounts.mint.key();
        let treasury = accounts.treasury.key();
        let program = accounts.token_program.key();
        let bump = [accounts.pool.bump];
        let seeds: &[&[u8]] = &[b"pool", mint.as_ref(), &bump];
        let signer = &[seeds];
        let mut sources = Vec::<AccountInfo>::new();
        for source in ctx.remaining_accounts {
            require!(
                source.is_writable
                    && source.owner == &program
                    && source.key != &treasury
                    && !sources.iter().any(|existing| existing.key == source.key),
                AteneaError::InvalidSource
            );
            let bytes = source.try_borrow_data()?;
            let token = StateWithExtensions::<RawTokenAccount>::unpack(&bytes)?;
            require!(
                token.base.mint == mint && token.get_extension::<TransferFeeAmount>().is_ok(),
                AteneaError::InvalidSource
            );
            sources.push(source.clone());
        }
        if !sources.is_empty() {
            fee::withdraw_withheld_tokens_from_accounts(
                CpiContext::new_with_signer(
                    program,
                    fee::WithdrawWithheldTokensFromAccounts {
                        token_program_id: accounts.token_program.to_account_info(),
                        mint: accounts.mint.to_account_info(),
                        destination: accounts.treasury.to_account_info(),
                        authority: accounts.pool.to_account_info(),
                    },
                    signer,
                ),
                sources,
            )?;
        }
        // Token-2022 lets anyone harvest account fees to the mint.
        fee::withdraw_withheld_tokens_from_mint(CpiContext::new_with_signer(
            program,
            fee::WithdrawWithheldTokensFromMint {
                token_program_id: accounts.token_program.to_account_info(),
                mint: accounts.mint.to_account_info(),
                destination: accounts.treasury.to_account_info(),
                authority: accounts.pool.to_account_info(),
            },
            signer,
        ))?;
        accounts.treasury.reload()?;
        accounts.pool.total_swept = checked_add(
            accounts.pool.total_swept,
            checked_sub(accounts.treasury.amount, before)?,
        )?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(init, payer = authority, space = 8 + Pool::INIT_SPACE, seeds = [b"pool", mint.key().as_ref()], bump)]
    pub pool: Account<'info, Pool>,
    #[account(init_if_needed, payer = authority, associated_token::mint = mint, associated_token::authority = pool, associated_token::token_program = token_program)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SweepFees<'info> {
    #[account(mut, has_one = mint, has_one = treasury, seeds = [b"pool", mint.key().as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = pool, associated_token::token_program = token_program)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Program<'info, Token2022>,
}

#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub treasury: Pubkey,
    pub verifier: Pubkey,
    pub reserved: u64,
    pub total_swept: u64,
    pub total_paid: u64,
    pub paused: bool,
    pub bump: u8,
}

fn checked_add(left: u64, right: u64) -> Result<u64> {
    left.checked_add(right)
        .ok_or_else(|| error!(AteneaError::Arithmetic))
}

fn checked_sub(left: u64, right: u64) -> Result<u64> {
    left.checked_sub(right)
        .ok_or_else(|| error!(AteneaError::Arithmetic))
}

#[error_code]
pub enum AteneaError {
    #[msg("Mint authorities, extensions, or transfer fees are invalid")]
    InvalidMint,
    #[msg("Invalid verifier")]
    InvalidVerifier,
    #[msg("Invalid fee source")]
    InvalidSource,
    #[msg("Arithmetic overflow or underflow")]
    Arithmetic,
}
