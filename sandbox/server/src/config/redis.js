import Redis from 'ioredis';
import { deletePod } from '../kubernetes/pod.js';
import { deleteService } from '../kubernetes/service.js';

const redis = new Redis(process.env.REDIS_URL);

const subscriber = new Redis(process.env.REDIS_URL);

export async function createSandboxKey(sandboxId) {
    await redis.set(`sandbox:${sandboxId}`, JSON.stringify({
        status: 'active'
    }), "EX", 60 * 20) // Key expires in 20 minutes;
}

export async function deleteSandboxKey(sandboxId) {
    await redis.del(`sandbox:${sandboxId}`);
}

export async function existsSandboxKey(sandboxId) {
    return (await redis.exists(`sandbox:${sandboxId}`)) === 1;
}

const ignoreNotFound = async (operation) => {
    try {
        await operation();
    } catch (error) {
        if (error?.code !== 404 && error?.response?.statusCode !== 404) throw error;
    }
};

subscriber.config('SET', 'notify-keyspace-events', 'Ex').catch((err) => {
    console.warn('Could not enable notify-keyspace-events (relying on server/orphan reaper):', err?.message);
});

subscriber.subscribe('__keyevent@0__:expired')

subscriber.on('message', async (channel, key) => {
    if (!key?.startsWith('sandbox:')) return;
    console.log(`Key expired: ${key}`);

    /**
     *  sandbox:019e4104-020b-764e-b366-74ee0429d36a
     */
    const sandboxId = key.split(':')[ 1 ];
    if (!sandboxId) return;

    // Delete the associated Kubernetes resources safely (404-tolerant across replicas)
    await Promise.allSettled([
        ignoreNotFound(() => deletePod(sandboxId)),
        ignoreNotFound(() => deleteService(sandboxId))
    ]);
})

export default { subscriber }
