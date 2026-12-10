import Redis from 'ioredis';

import "./env.js";

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379',{
    maxRetriesPerRequest:3,
    retryStrategy(times){
        const delay = Math.min(times * 50, 2000);
        return delay;
    }
});

redis.on('connect',()=>
{
    console.log('✅ Connected to Redis');
});

redis.on('error',(err)=>{
    console.error('❌ Redis connection error', err);
})

const initRedis = async()=>{
     try{
        const pong = await redis.ping();

     console.log(`Redis ping response: ${pong}`);
     }catch(err){
        console.error('❌ Redis ping failed:', err);
     }
}


export { redis , initRedis };
