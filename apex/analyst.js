// Restrict Qwen to choosing evidence. The browser renders the original facts.
export async function selectObservation(body, signal, request = fetch) {
  const {question,options} = body;
  if (typeof question !== 'string' || question.length>240 || !Array.isArray(options) ||
      !options.length || options.length>6 || options.some(o=>typeof o!=='string'||o.length>250))
    throw new TypeError('Invalid analysis request');
  const ids = options.map((_,i)=>i);
  const response = await request('http://127.0.0.1:11434/api/chat',{
    method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      model:'qwen3:4b-instruct',stream:false,keep_alive:'5m',
      options:{temperature:0,num_predict:24},
      format:{type:'object',properties:{index:{type:'integer',enum:ids}},required:['index']},
      messages:[
        {role:'system',content:'Pick the single observation most relevant to the racing question. For general lap review prefer the largest time loss. Return its zero-based index.'},
        {role:'user',content:JSON.stringify({question,observations:options.map((text,index)=>({index,text}))})}
      ]
    })
  });
  if (!response.ok) return null;
  const {index} = JSON.parse((await response.json()).message.content);
  return ids.includes(index) ? index : null;
}
