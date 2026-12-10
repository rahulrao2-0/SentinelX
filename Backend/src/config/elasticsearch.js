import { Client } from "@elastic/elasticsearch";

import "./env.js";

const LOGS_INDEX = 'sentinelx_logs';

const esClient = new Client(
    {
        node:process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
    }
);

const  initElasticsearch = async ()=>{
    try{

        await esClient.ping();
        console.log('elaticsearch cluster is up and running');
        const indexExists = await esClient.indices.exists({ index: LOGS_INDEX });

        if(!indexExists){
            await esClient.indices.create({
                index:LOGS_INDEX,
                settings:{
                    number_of_shards:1,
                    number_of_replicas:0,
                    refresh_interval:'1s'
                },
                mappings:{
                    properties:{
                        projectId:{type:'keyword'},
                        service:{type:'keyword'},
                        level:{type:'keyword'},
                        traceId:{type:'keyword'},
                        message:{
                            type:'text',
                            fields:{
                                keyword:{type:'keyword',ignore_above:256},
                            },
                        },
                        timestamp:{type:'date'},
                        receivedAt:{type:'date'},
                        metadata:{type:'flattened'},
                    },
                },
            });
            console.log('Created ElasticSearch index:', LOGS_INDEX);
        }

    }catch(err){
        console.log('Error initializing Elasticsearch:', err);
        throw err;
        }
}

export { esClient, initElasticsearch, LOGS_INDEX };