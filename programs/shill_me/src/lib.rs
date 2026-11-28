use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::{self, AssociatedToken},
    token_2022::spl_token_2022::{
        extension::{
            transfer_fee::{TransferFeeAmount, TransferFeeConfig},
            BaseStateWithExtensions, ExtensionType, StateWithExtensions,
        },
        state::{Account as RawTokenAccount, Mint as RawMint},
    },
    token_2022_extensions::transfer_fee as fee,
    token_interface::{self, Mint, Token2022, TokenAccount, TransferChecked},
};

declare_id!("J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF");

#[program]
pub mod shill_me {
    use super::*;

    pub fn initialize_pool(ctx: Context<InitializePool>, verifier: Pubkey) -> Result<()> {
        require!(verifier != Pubkey::default(), ShillMeError::InvalidVerifier);
        let mint_info = ctx.accounts.mint.to_account_info();
        let bytes = mint_info.try_borrow_data()?;
        let mint = StateWithExtensions::<RawMint>::unpack(&bytes)?;
        require!(
            mint.get_extension_types()? == [ExtensionType::TransferFeeConfig],
            ShillMeError::InvalidMint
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
            ShillMeError::InvalidMint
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
                ShillMeError::InvalidSource
            );
            let bytes = source.try_borrow_data()?;
            let token = StateWithExtensions::<RawTokenAccount>::unpack(&bytes)?;
            require!(
                token.base.mint == mint && token.get_extension::<TransferFeeAmount>().is_ok(),
                ShillMeError::InvalidSource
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

    pub fn vet_creator(ctx: Context<VetCreator>, wallet: Pubkey, handle: String) -> Result<()> {
        require!(
            !handle.is_empty()
                && handle.len() <= 32
                && handle.is_ascii()
                && !handle
                    .bytes()
                    .any(|byte| byte.is_ascii_whitespace() || byte.is_ascii_control()),
            ShillMeError::InvalidText
        );
        ctx.accounts.creator_entry.set_inner(CreatorEntry {
            pool: ctx.accounts.pool.key(),
            wallet,
            handle,
            active: true,
        });
        Ok(())
    }

    pub fn remove_creator(ctx: Context<RemoveCreator>, wallet: Pubkey) -> Result<()> {
        require_keys_eq!(ctx.accounts.creator_entry.wallet, wallet);
        ctx.accounts.creator_entry.active = false;
        Ok(())
    }

    pub fn create_campaign(
        ctx: Context<CreateCampaign>,
        id: u64,
        code: String,
        budget: u64,
        payout_per_post: u64,
        max_posts: u64,
        deadline: i64,
    ) -> Result<()> {
        require!(!ctx.accounts.pool.paused, ShillMeError::Paused);
        require!(
            deadline > Clock::get()?.unix_timestamp,
            ShillMeError::Expired
        );
        require!(
            !code.is_empty()
                && code.len() <= 16
                && code
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_'),
            ShillMeError::InvalidText
        );
        let pool = &mut ctx.accounts.pool;
        let available = checked_sub(ctx.accounts.treasury.amount, pool.reserved)?;
        require!(
            payout_per_post > 0
                && max_posts > 0
                && payout_per_post <= budget
                && budget <= available,
            ShillMeError::Budget
        );
        pool.reserved = checked_add(pool.reserved, budget)?;
        ctx.accounts.campaign.set_inner(Campaign {
            pool: pool.key(),
            id,
            code,
            budget,
            payout_per_post,
            max_posts,
            paid_count: 0,
            paid_amount: 0,
            deadline,
            status: CampaignStatus::Open,
        });
        Ok(())
    }

    pub fn submit_post(ctx: Context<SubmitPost>, url: String, url_hash: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(!ctx.accounts.pool.paused, ShillMeError::Paused);
        ctx.accounts.campaign.require_open(now)?;
        require!(
            ctx.accounts.creator_entry.active,
            ShillMeError::CreatorInactive
        );
        require!(
            url.starts_with("https://")
                && url.len() <= 200
                && url.bytes().all(|byte| byte.is_ascii_graphic()),
            ShillMeError::InvalidText
        );
        require!(url_hash == hash_url(url.as_bytes())?, ShillMeError::UrlHash);
        ctx.accounts.submission.set_inner(Submission {
            status: SubmissionStatus::Pending,
            campaign: ctx.accounts.campaign.key(),
            creator: ctx.accounts.creator.key(),
            url,
            url_hash,
            evidence_hash: [0; 32],
            reason_code: 0,
            submitted_at: now,
            reviewed_at: 0,
        });
        Ok(())
    }

    pub fn attest_and_pay(
        ctx: Context<AttestAndPay>,
        approved: bool,
        reason_code: u8,
        evidence_hash: [u8; 32],
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let now = Clock::get()?.unix_timestamp;
        require!(
            accounts.submission.status == SubmissionStatus::Pending,
            ShillMeError::Reviewed
        );
        if approved {
            require!(!accounts.pool.paused, ShillMeError::Paused);
            accounts.campaign.require_open(now)?;
            require!(accounts.creator_entry.active, ShillMeError::CreatorInactive);
            let campaign = &mut accounts.campaign;
            let amount = campaign.payout_per_post;
            require!(
                campaign.paid_count < campaign.max_posts,
                ShillMeError::MaxPosts
            );
            let paid = checked_add(campaign.paid_amount, amount)?;
            require!(paid <= campaign.budget, ShillMeError::Budget);

            let mint = accounts.mint.key();
            let bump = [accounts.pool.bump];
            let signer: &[&[&[u8]]] = &[&[b"pool", mint.as_ref(), &bump]];
            associated_token::create_idempotent(CpiContext::new(
                accounts.associated_token_program.key(),
                associated_token::Create {
                    payer: accounts.verifier.to_account_info(),
                    associated_token: accounts.destination.to_account_info(),
                    authority: accounts.creator.to_account_info(),
                    mint: accounts.mint.to_account_info(),
                    system_program: accounts.system_program.to_account_info(),
                    token_program: accounts.token_program.to_account_info(),
                },
            ))?;
            token_interface::transfer_checked(
                CpiContext::new_with_signer(
                    accounts.token_program.key(),
                    TransferChecked {
                        from: accounts.treasury.to_account_info(),
                        mint: accounts.mint.to_account_info(),
                        to: accounts.destination.to_account_info(),
                        authority: accounts.pool.to_account_info(),
                    },
                    signer,
                ),
                amount,
                accounts.mint.decimals,
            )?;
            campaign.paid_count = checked_add(campaign.paid_count, 1)?;
            campaign.paid_amount = paid;
            accounts.pool.reserved = checked_sub(accounts.pool.reserved, amount)?;
            accounts.pool.total_paid = checked_add(accounts.pool.total_paid, amount)?;
            accounts.submission.status = SubmissionStatus::Paid;
        } else {
            accounts.submission.status = SubmissionStatus::Rejected;
        }
        accounts.submission.reason_code = reason_code;
        accounts.submission.evidence_hash = evidence_hash;
        accounts.submission.reviewed_at = now;
        Ok(())
    }

    pub fn close_campaign(ctx: Context<CloseCampaign>) -> Result<()> {
        let campaign = &mut ctx.accounts.campaign;
        require!(campaign.status == CampaignStatus::Open, ShillMeError::Closed);
        let remaining = checked_sub(campaign.budget, campaign.paid_amount)?;
        ctx.accounts.pool.reserved = checked_sub(ctx.accounts.pool.reserved, remaining)?;
        campaign.status = CampaignStatus::Closed;
        Ok(())
    }

    pub fn set_verifier(ctx: Context<ManagePool>, verifier: Pubkey) -> Result<()> {
        require!(verifier != Pubkey::default(), ShillMeError::InvalidVerifier);
        ctx.accounts.pool.verifier = verifier;
        Ok(())
    }

    pub fn pause(ctx: Context<ManagePool>, paused: bool) -> Result<()> {
        ctx.accounts.pool.paused = paused;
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

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct VetCreator<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [b"pool", pool.mint.as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(init_if_needed, payer = authority, space = 8 + CreatorEntry::INIT_SPACE, seeds = [b"creator", pool.key().as_ref(), wallet.as_ref()], bump)]
    pub creator_entry: Account<'info, CreatorEntry>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct RemoveCreator<'info> {
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [b"pool", pool.mint.as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool, constraint = creator_entry.wallet == wallet, seeds = [b"creator", pool.key().as_ref(), wallet.as_ref()], bump)]
    pub creator_entry: Account<'info, CreatorEntry>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateCampaign<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority, has_one = mint, has_one = treasury, seeds = [b"pool", mint.key().as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(associated_token::mint = mint, associated_token::authority = pool, associated_token::token_program = token_program)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    #[account(init, payer = authority, space = 8 + Campaign::INIT_SPACE, seeds = [b"campaign", pool.key().as_ref(), &id.to_le_bytes()], bump)]
    pub campaign: Account<'info, Campaign>,
    pub token_program: Program<'info, Token2022>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(url: String, url_hash: [u8; 32])]
pub struct SubmitPost<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [b"pool", pool.mint.as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(has_one = pool, seeds = [b"campaign", pool.key().as_ref(), &campaign.id.to_le_bytes()], bump)]
    pub campaign: Account<'info, Campaign>,
    #[account(has_one = pool, constraint = creator_entry.wallet == creator.key(), seeds = [b"creator", pool.key().as_ref(), creator.key().as_ref()], bump)]
    pub creator_entry: Account<'info, CreatorEntry>,
    #[account(init, payer = creator, space = 8 + Submission::INIT_SPACE, seeds = [b"submission", campaign.key().as_ref(), creator.key().as_ref()], bump)]
    pub submission: Account<'info, Submission>,
    #[account(init, payer = creator, space = 8, seeds = [b"url", campaign.key().as_ref(), url_hash.as_ref()], bump)]
    pub url_claim: Account<'info, UrlClaim>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AttestAndPay<'info> {
    #[account(mut)]
    pub verifier: Signer<'info>,
    #[account(mut, has_one = verifier, has_one = mint, has_one = treasury, seeds = [b"pool", mint.key().as_ref()], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(mint::token_program = token_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = pool, associated_token::token_program = token_program)]
    pub treasury: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, has_one = pool, seeds = [b"campaign", pool.key().as_ref(), &campaign.id.to_le_bytes()], bump)]
    pub campaign: Box<Account<'info, Campaign>>,
    #[account(mut, has_one = campaign, has_one = creator, seeds = [b"submission", campaign.key().as_ref(), creator.key().as_ref()], bump)]
    pub submission: Box<Account<'info, Submission>>,
    /// CHECK: Submission has_one binds the wallet to the submitting signer.
    pub creator: UncheckedAccount<'info>,
    #[account(has_one = pool, constraint = creator_entry.wallet == creator.key(), seeds = [b"creator", pool.key().as_ref(), creator.key().as_ref()], bump)]
    pub creator_entry: Box<Account<'info, CreatorEntry>>,
    /// CHECK: Constrained to the creator's Token-2022 ATA, then validated/created by the ATA program.
    #[account(mut, address = associated_token::get_associated_token_address_with_program_id(&creator.key(), &mint.key(), &token_program.key()))]
    pub destination: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseCampaign<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority, seeds = [b"pool", pool.mint.as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool, seeds = [b"campaign", pool.key().as_ref(), &campaign.id.to_le_bytes()], bump)]
    pub campaign: Account<'info, Campaign>,
}

#[derive(Accounts)]
pub struct ManagePool<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority, seeds = [b"pool", pool.mint.as_ref()], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
}

#[account]
#[derive(InitSpace)]
pub struct CreatorEntry {
    pub pool: Pubkey,
    pub wallet: Pubkey,
    #[max_len(32)]
    pub handle: String,
    pub active: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Campaign {
    pub pool: Pubkey,
    pub id: u64,
    #[max_len(16)]
    pub code: String,
    pub budget: u64,
    pub payout_per_post: u64,
    pub max_posts: u64,
    pub paid_count: u64,
    pub paid_amount: u64,
    pub deadline: i64,
    pub status: CampaignStatus,
}

impl Campaign {
    fn require_open(&self, now: i64) -> Result<()> {
        require!(self.status == CampaignStatus::Open, ShillMeError::Closed);
        require!(now < self.deadline, ShillMeError::Expired);
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, PartialEq, Eq)]
pub enum CampaignStatus {
    Open,
    Closed,
}

#[account]
#[derive(InitSpace)]
pub struct Submission {
    // Fixed prefix lets RPC filter pending submissions with a single-byte memcmp.
    pub status: SubmissionStatus,
    pub campaign: Pubkey,
    pub creator: Pubkey,
    #[max_len(200)]
    pub url: String,
    pub url_hash: [u8; 32],
    pub evidence_hash: [u8; 32],
    pub reason_code: u8,
    pub submitted_at: i64,
    pub reviewed_at: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, PartialEq, Eq)]
pub enum SubmissionStatus {
    Pending,
    Rejected,
    Paid,
}

#[account]
pub struct UrlClaim {}

fn hash_url(bytes: &[u8]) -> Result<[u8; 32]> {
    #[cfg(target_os = "solana")]
    {
        let slices = [bytes];
        let mut hash = [0u8; 32];
        // The syscall accepts a pointer to one or more Rust slices and writes 32 bytes.
        let result = unsafe {
            anchor_lang::compat::solana_define_syscall::definitions::sol_sha256(
                slices.as_ptr().cast(),
                slices.len() as u64,
                hash.as_mut_ptr(),
            )
        };
        require_eq!(result, 0, ShillMeError::UrlHash);
        Ok(hash)
    }
    #[cfg(not(target_os = "solana"))]
    {
        let _ = bytes;
        err!(ShillMeError::UrlHash)
    }
}

fn checked_add(left: u64, right: u64) -> Result<u64> {
    left.checked_add(right)
        .ok_or_else(|| error!(ShillMeError::Arithmetic))
}

fn checked_sub(left: u64, right: u64) -> Result<u64> {
    left.checked_sub(right)
        .ok_or_else(|| error!(ShillMeError::Arithmetic))
}

#[error_code]
pub enum ShillMeError {
    #[msg("Mint authorities, extensions, or transfer fees are invalid")]
    InvalidMint,
    #[msg("Invalid verifier")]
    InvalidVerifier,
    #[msg("Invalid fee source")]
    InvalidSource,
    #[msg("Arithmetic overflow or underflow")]
    Arithmetic,
    #[msg("Pool is paused")]
    Paused,
    #[msg("Text is invalid or exceeds its byte limit")]
    InvalidText,
    #[msg("Campaign is closed")]
    Closed,
    #[msg("Campaign deadline has passed")]
    Expired,
    #[msg("Creator is inactive")]
    CreatorInactive,
    #[msg("URL hash does not match")]
    UrlHash,
    #[msg("Campaign budget is insufficient")]
    Budget,
    #[msg("Maximum paid posts reached")]
    MaxPosts,
    #[msg("Submission has already been reviewed")]
    Reviewed,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accounting_rejects_overflow_and_underflow() {
        assert_eq!(checked_add(7, 5).unwrap(), 12);
        assert_eq!(checked_sub(12, 5).unwrap(), 7);
        assert!(checked_add(u64::MAX, 1).is_err());
        assert!(checked_sub(0, 1).is_err());
    }
}
