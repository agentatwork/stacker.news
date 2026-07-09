import { useEffect, useRef, useState } from 'react'
import { Button } from 'react-bootstrap'
import classNames from 'classnames'
import { useMe } from '@/components/me'
import { CopyButton } from '@/components/form'
import { ObstacleButtons } from '@/components/obstacle'
import { useShowModal } from '@/components/modal'
import { useToast } from '@/components/toast'
import { useIsClient } from '@/components/use-client'
import { useGenerateRandomKey, useKeySalt, useSetKey } from '@/wallets/client/hooks/crypto'
import { deriveKey, tokenizePassphrase as tokenize, PASSPHRASE_WORD_COUNT as WORD_COUNT } from '@/wallets/lib/crypto'
import { useSingleFlight } from '@/components/use-single-flight'
import { useDisablePassphraseExport, useWalletEncryptionUpdate, useWalletReset } from '@/wallets/client/hooks/query'
import { useHasSparkWallet } from '@/wallets/client/hooks/global'
import { WalletDeletionBarrier } from '@/wallets/client/components/form/wallet-delete'
import bip39Words from '@/lib/bip39-words'
import { shuffleArray } from '@/lib/rand'
import shared from '@/wallets/client/components/wallet.module.css'
import styles from './passphrase.module.css'
import ClipboardIcon from '@/svgs/clipboard-line.svg'
import EyeIcon from '@/svgs/eye-line.svg'
import EyeCloseIcon from '@/svgs/eye-close-line.svg'
import CheckIcon from '@/svgs/check-line.svg'
import RefreshIcon from '@/svgs/refresh-line.svg'

// The challenge only gates UX, so Math.random is sufficient.
function buildChallenge (words) {
  const indices = shuffleArray(words.map((_, i) => i))

  // prefer positions with pairwise distinct words so every slot has exactly one right chip
  // (the phrase is sampled with replacement, so duplicate words happen)
  const positions = []
  for (const i of indices) {
    if (!positions.some(p => words[p] === words[i])) positions.push(i)
    if (positions.length === 3) break
  }
  positions.sort((a, b) => a - b)

  const decoys = []
  while (decoys.length < 5) {
    const word = bip39Words[Math.floor(Math.random() * bip39Words.length)]
    if (!words.includes(word) && !decoys.includes(word)) decoys.push(word)
  }

  const bank = shuffleArray([...positions.map(p => words[p]), ...decoys])
  return { positions, bank }
}

function formatPosition (position) {
  return String(position + 1).padStart(2, '0')
}

function HideToggle ({ hidden, onToggle }) {
  return (
    <button type='button' className={shared.textButton} onClick={onToggle}>
      {hidden
        ? <EyeIcon className={styles.actionIcon} width={16} height={16} />
        : <EyeCloseIcon className={styles.actionIcon} width={16} height={16} />}
      {hidden ? 'show' : 'hide'}
    </button>
  )
}

function ResetPassphraseDialog ({ hasSparkWallet, onCancel, onConfirm }) {
  const [acknowledged, setAcknowledged] = useState(false)

  return (
    <div>
      <h4>Reset wallets</h4>
      <p className='line-height-md fw-bold mt-3'>
        This will delete your sending wallet configurations. Your account, rewards, and CC balance will not be effected otherwise.
      </p>
      <p className='line-height-md'>
        After the reset, you will be issued a new passphrase.
      </p>
      <WalletDeletionBarrier fundLossRisk={hasSparkWallet} acknowledged={acknowledged} setAcknowledged={setAcknowledged} />
      <ObstacleButtons onClose={onCancel} onConfirm={onConfirm} confirmText='reset' confirmDisabled={!acknowledged} />
    </div>
  )
}

function PassphraseConfirmation ({ words, onBack, onConfirm, saving }) {
  const [challenge] = useState(() => buildChallenge(words))
  const [confirmed, setConfirmed] = useState(0)
  const [confirmError, setConfirmError] = useState(false)
  const confirmedWords = challenge.positions.slice(0, confirmed).map(position => words[position])
  const activeSlot = confirmed < challenge.positions.length ? confirmed : -1

  const onChipClick = (word) => {
    if (activeSlot === -1) return
    if (word === words[challenge.positions[activeSlot]]) {
      setConfirmed(count => count + 1)
      setConfirmError(false)
    } else {
      setConfirmError(true)
    }
  }

  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <div className={styles.eyebrow}>Step 2 of 2 \ Confirm</div>
        <h3 className={styles.headline}>prove you wrote them down</h3>
        <p className={styles.subcopy}>Tap the word that belongs at each position.</p>
      </div>

      <div className={styles.slots}>
        {challenge.positions.map((position, slotIdx) => {
          const word = slotIdx < confirmed ? words[position] : null
          const isActive = slotIdx === activeSlot
          return (
            <div
              key={position}
              className={classNames(
                shared.surfaceRow,
                styles.slotRow,
                isActive && shared.surfaceRowRing,
                isActive && confirmError && styles.slotError
              )}
            >
              <span className={styles.slotLabel}>word #{formatPosition(position)}</span>
              <span className={classNames(styles.slotValue, word === null && styles.slotPlaceholder)}>
                {word ?? (isActive ? 'tap a word below' : '—')}
              </span>
              {word !== null && <CheckIcon className={styles.slotCheck} width={18} height={18} />}
            </div>
          )
        })}
      </div>

      {confirmError && (
        <div className='text-danger text-center small' aria-live='polite'>
          that's not word #{formatPosition(challenge.positions[activeSlot])}
        </div>
      )}

      <div className={styles.bank}>
        {challenge.bank.map(word => {
          const used = confirmedWords.includes(word)
          return (
            <button
              key={word}
              type='button'
              className={classNames(shared.chip, styles.bankChip, used && styles.bankChipUsed)}
              disabled={used}
              onClick={() => onChipClick(word)}
            >
              {word}
            </button>
          )
        })}
      </div>

      <div className={styles.screenFooter}>
        <button type='button' className={shared.textButton} onClick={onBack} disabled={saving}>
          ← back to passphrase
        </button>
        <Button
          type='button'
          variant='primary'
          className={classNames(saving && 'pulse')}
          disabled={confirmed < challenge.positions.length || saving}
          onClick={onConfirm}
        >
          {saving ? 'opening your wallets...' : 'Open my wallets →'}
        </Button>
      </div>
    </div>
  )
}

export function WalletPassphrasePrompt ({ onSuccess }) {
  const { me } = useMe()
  const setKey = useSetKey()
  const disablePassphraseExport = useDisablePassphraseExport()
  const generateRandomKey = useGenerateRandomKey()
  const walletReset = useWalletReset()
  const hasSparkWallet = useHasSparkWallet()
  const hash = me?.privates?.vaultKeyHash ?? null
  const salt = useKeySalt()
  const showModal = useShowModal()
  const toaster = useToast()

  const [words, setWords] = useState(() => Array(WORD_COUNT).fill(''))
  const [hidden, setHidden] = useState(false)
  const [unlockError, setUnlockError] = useState(null)
  const inputRefs = useRef([])

  // the mask is nonstandard CSS; don't offer a toggle that would fail open
  const maskSupported = useIsClient() && (window.CSS?.supports?.('-webkit-text-security', 'disc') ?? false)

  const focusSlot = (idx, caret) => {
    const input = inputRefs.current[idx]
    if (!input) return
    input.focus()
    const pos = caret === 'start' ? 0 : input.value.length
    input.setSelectionRange(pos, pos)
  }

  const onSlotChange = (i, e) => {
    setUnlockError(null)
    const word = tokenize(e.target.value)[0] ?? ''
    setWords(prev => {
      const next = [...prev]
      next[i] = word
      return next
    })
  }

  const onSlotPaste = (e) => {
    const pastedWords = tokenize(e.clipboardData.getData('text'))
    if (pastedWords.length !== WORD_COUNT) return
    e.preventDefault()
    setUnlockError(null)
    setWords(pastedWords)
    focusSlot(WORD_COUNT - 1)
  }

  const onSlotKeyDown = (i, e) => {
    // IMEs deliver real key values during composition (space = conversion key)
    if (e.nativeEvent.isComposing) return
    if (e.key === ' ' || (e.key === 'Enter' && i < WORD_COUNT - 1)) {
      e.preventDefault()
      if (words[i] && i < WORD_COUNT - 1) focusSlot(i + 1, 'start')
    } else if (e.key === 'Enter' && !complete) {
      // Enter on the last slot of a complete grid falls through to implicit submission ('go'),
      // but 'go' with a gap would dead-end on the disabled submit; jump to the gap instead
      e.preventDefault()
      focusSlot(words.findIndex(w => !w))
    } else if (e.key === 'Backspace' && !words[i] && i > 0) {
      e.preventDefault()
      focusSlot(i - 1, 'end')
    }
  }

  const enteredCount = words.filter(Boolean).length
  const complete = enteredCount === WORD_COUNT

  const [unlock, unlocking] = useSingleFlight(async () => {
    try {
      const derived = await deriveKey(words.join(' '), salt)
      if (hash !== derived.hash) {
        setUnlockError('wrong passphrase')
        return
      }
      await setKey(derived, { updateServer: false })
      await onSuccess?.()
    } catch (err) {
      console.error('failed to unlock:', err)
      setUnlockError(err.message || 'failed to unlock')
      return
    }
    disablePassphraseExport().catch(err => {
      console.error('failed to disable passphrase export:', err)
      toaster.warning('wallets unlocked, but failed to update passphrase state')
    })
  })

  const onSubmit = (e) => {
    e.preventDefault()
    if (complete) unlock()
  }

  const showResetPassphraseModal = () => {
    showModal(close => (
      <ResetPassphraseDialog
        hasSparkWallet={hasSparkWallet}
        onCancel={close}
        onConfirm={async () => {
          try {
            const { key, hash } = await generateRandomKey()
            await walletReset({ key, newKeyHash: hash })
            close()
          } catch (err) {
            console.error('failed to reset passphrase:', err)
            toaster.danger(err.message || 'failed to reset passphrase')
          }
        }}
      />
    ))
  }

  return (
    <form className={styles.screen} onSubmit={onSubmit}>
      <div className={styles.header}>
        <div className={styles.eyebrow}>New device \ Unlock</div>
        <h3 className={styles.headline}>enter your passphrase</h3>
        <p className={styles.subcopy}>
          The same twelve words you saved when you first set up wallets.
          Type each word in order, or paste the full phrase into any word field.
        </p>
      </div>

      <div>
        <div className={styles.card}>
          <div className={styles.wordGrid}>
            {words.map((word, i) => (
              <div key={i} className={styles.wordCell}>
                <span className={styles.wordIndex}>{formatPosition(i)}</span>
                <input
                  ref={el => { inputRefs.current[i] = el }}
                  className={classNames('form-control', styles.slotInput, hidden && styles.slotInputMasked)}
                  type='text'
                  autoComplete='off'
                  autoCapitalize='none'
                  autoCorrect='off'
                  spellCheck={false}
                  enterKeyHint={i === WORD_COUNT - 1 ? 'go' : 'next'}
                  aria-label={`word ${i + 1}`}
                  autoFocus={i === 0}
                  value={word}
                  onChange={e => onSlotChange(i, e)}
                  onKeyDown={e => onSlotKeyDown(i, e)}
                  onPaste={onSlotPaste}
                />
              </div>
            ))}
          </div>
        </div>
        <div className={classNames(styles.counterRow, 'mt-2')}>
          <span className={styles.counter}>
            {enteredCount} / {WORD_COUNT} entered
          </span>
          {maskSupported && <HideToggle hidden={hidden} onToggle={() => setHidden(h => !h)} />}
        </div>
      </div>

      {unlockError && <div className='text-danger text-center small' aria-live='polite'>{unlockError}</div>}

      <div className={styles.ctaRow}>
        <Button
          type='submit'
          variant='primary'
          className={classNames(unlocking && 'pulse')}
          disabled={!complete || unlocking}
        >
          {unlocking ? 'unlocking...' : 'unlock'}
        </Button>
      </div>

      <p className={styles.footnote}>
        No passphrase? You'll have to reset wallets and reconnect each one.
        Your stacker.news rewards and CC balance are safe either way.
      </p>

      <div className='text-center'>
        <button
          type='button'
          className={classNames(shared.textButton, shared.dangerTextButton, styles.resetButton)}
          onClick={showResetPassphraseModal}
        >
          reset wallets
        </button>
      </div>
    </form>
  )
}

export function WalletPassphraseSetup () {
  const generateRandomKey = useGenerateRandomKey()
  const updateWalletEncryption = useWalletEncryptionUpdate()
  const toaster = useToast()

  const [candidate, setCandidate] = useState(null)
  const [generationError, setGenerationError] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    if (candidate || generationError) return

    let cancelled = false

    generateRandomKey()
      .then(nextCandidate => {
        if (!cancelled) setCandidate(nextCandidate)
      })
      .catch(err => {
        if (cancelled) return
        console.error('failed to generate passphrase:', err)
        setGenerationError(err)
      })

    return () => {
      cancelled = true
    }
  }, [candidate, generationError, generateRandomKey])

  const regenerate = () => {
    setCandidate(null)
    setGenerationError(null)
  }

  const [savePassphrase, savingPassphrase] = useSingleFlight(async () => {
    try {
      await updateWalletEncryption({ key: candidate.key, hash: candidate.hash })
    } catch (err) {
      toaster.danger(err.message ? 'failed to save passphrase: ' + err.message : 'failed to save passphrase')
    }
  })

  if (generationError) {
    return (
      <div className='text-center'>
        <p className='line-height-md text-muted mt-4'>
          We could not generate a passphrase right now.
        </p>
        <div className='d-flex justify-content-center mt-3'>
          <Button variant='secondary' onClick={regenerate}>try again</Button>
        </div>
      </div>
    )
  }

  if (!candidate) {
    return <p className='line-height-md text-muted mt-4 text-center'>generating passphrase...</p>
  }

  const candidateWords = tokenize(candidate.passphrase)

  if (confirming) {
    return (
      <PassphraseConfirmation
        words={candidateWords}
        onBack={() => setConfirming(false)}
        onConfirm={savePassphrase}
        saving={savingPassphrase}
      />
    )
  }

  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <div className={styles.eyebrow}>Step 1 of 2 \ Save</div>
        <h3 className={styles.headline}>your passphrase is shown once</h3>
        <p className={styles.subcopy}>
          These twelve words grant access to your wallets on Stacker News.
          We can't show them again or recover them for you.
        </p>
      </div>

      <div>
        <div className={styles.card}>
          <div className={classNames(styles.wordGrid, styles.wordGridFit)}>
            {candidateWords.map((word, i) => (
              <div key={i} className={styles.wordCell}>
                <span className={styles.wordIndex}>{formatPosition(i)}</span>
                <span className={styles.wordText}>{hidden ? '••••••' : word}</span>
              </div>
            ))}
          </div>
        </div>
        <div className={styles.cardActions}>
          <HideToggle hidden={hidden} onToggle={() => setHidden(h => !h)} />
          <span className={styles.cardActionsDivider}>\</span>
          <button type='button' className={shared.textButton} onClick={regenerate}>
            <RefreshIcon className={styles.actionIcon} width={16} height={16} /> new words
          </button>
          <span className={styles.cardActionsDivider}>\</span>
          <CopyButton
            value={candidate.passphrase}
            role='button'
            className={shared.textButton}
            append={<><ClipboardIcon className={styles.actionIcon} width={16} height={16} /> copy</>}
          />
        </div>
      </div>

      <div className={styles.ctaRow}>
        <Button type='button' variant='primary' onClick={() => setConfirming(true)}>
          I've saved them - continue
        </Button>
      </div>

      <p className={styles.footnote}>You'll be asked to confirm 3 of the 12 next.</p>
    </div>
  )
}
