// Included by each contract so the workspace keeps its existing dependency graph.
#![allow(dead_code)]

use core::fmt::Debug;
use soroban_sdk::{storage::Persistent, symbol_short, Env, IntoVal, Symbol, TryFromVal, Val};

// About one week and one month at a five-second close interval. Override in
// ledgers when building the contract WASM.
const TTL_THRESHOLD: u32 = ledger_count(option_env!("TRUSTLEND_TTL_THRESHOLD"), 120_960);
const TTL_TARGET: u32 = ledger_count(option_env!("TRUSTLEND_TTL_TARGET"), 518_400);
const _: () = assert!(TTL_THRESHOLD > 0 && TTL_THRESHOLD < TTL_TARGET);

const fn ledger_count(value: Option<&str>, default: u32) -> u32 {
    let Some(value) = value else { return default };
    let bytes = value.as_bytes();
    let mut result = 0u32;
    let mut index = 0;
    while index < bytes.len() {
        assert!(bytes[index] >= b'0' && bytes[index] <= b'9', "invalid TTL");
        result = result * 10 + (bytes[index] - b'0') as u32;
        index += 1;
    }
    result
}

fn ttl(env: &Env) -> (u32, u32) {
    let target = TTL_TARGET.min(env.storage().max_ttl());
    (TTL_THRESHOLD.min(target), target)
}

pub fn extend_instance(env: &Env) {
    let (threshold, target) = ttl(env);
    env.storage().instance().extend_ttl(threshold, target);
}

// Renew the same persistent keys already used by deployed contracts, including
// records created before TTL renewal was introduced.
pub struct PersistentState<'a> {
    env: &'a Env,
    storage: Persistent,
}

pub fn persistent(env: &Env) -> PersistentState<'_> {
    PersistentState {
        env,
        storage: env.storage().persistent(),
    }
}

impl PersistentState<'_> {
    fn extend<K: IntoVal<Env, Val>>(&self, key: &K) {
        let (threshold, target) = ttl(self.env);
        self.storage.extend_ttl(key, threshold, target);
    }

    pub fn get<K, V>(&self, key: &K) -> Option<V>
    where
        K: IntoVal<Env, Val>,
        V: TryFromVal<Env, Val>,
        V::Error: Debug,
    {
        let value = self.storage.get(key);
        if value.is_some() {
            self.extend(key);
        }
        value
    }

    pub fn has<K: IntoVal<Env, Val>>(&self, key: &K) -> bool {
        let exists = self.storage.has(key);
        if exists {
            self.extend(key);
        }
        exists
    }

    pub fn set<K: IntoVal<Env, Val>, V: IntoVal<Env, Val>>(&self, key: &K, value: &V) {
        self.storage.set(key, value);
        self.extend(key);
    }
}

pub const REENTRANCY_LOCK: Symbol = symbol_short!("reentlock");

/// Guard an invocation through its last external call. A trapped invocation
/// rolls storage back. A normal return, including an early return, drops the lock.
pub struct ReentrancyGuard<'a, K: IntoVal<Env, Val>> {
    env: &'a Env,
    key: K,
}

pub fn lock(env: &Env) -> ReentrancyGuard<'_, Symbol> {
    ReentrancyGuard::acquire(env, REENTRANCY_LOCK)
}

impl<'a, K: IntoVal<Env, Val>> ReentrancyGuard<'a, K> {
    pub fn acquire(env: &'a Env, key: K) -> Self {
        let instance = env.storage().instance();
        if instance.get::<_, bool>(&key).unwrap_or(false) {
            panic!("Reentrancy lock is active");
        }
        instance.set(&key, &true);
        Self { env, key }
    }
}

impl<K: IntoVal<Env, Val>> Drop for ReentrancyGuard<'_, K> {
    fn drop(&mut self) {
        self.env.storage().instance().remove(&self.key);
    }
}
