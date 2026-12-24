// Offline artwork generator. Build with g++ -O3 -fopenmp and pipe stdout to a PPM reader.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <algorithm>
using namespace std;
struct RGB{
 double r,g,b;
 RGB operator*(double k) const{return {r*k,g*k,b*k};}
 RGB operator+(RGB v)const{return {r+v.r,g+v.g,b+v.b};}
};
double rand2(int x,int y){unsigned k=unsigned(x)*1897334677u+unsigned(y)*3812015801u;k=(k^(k>>16))*2246822519u;k=(k^(k>>13))*3266489917u;return (k^(k>>16))/4294967296.;}
double smooth(double t){return t*t*(3-2*t);}
double noise(double x,double y){
 int i=floor(x),j=floor(y);double u=smooth(x-i),v=smooth(y-j);
 return ((1-u)*rand2(i,j)+u*rand2(i+1,j))*(1-v)+v*((1-u)*rand2(i,j+1)+u*rand2(i+1,j+1));}
double fb(double x,double y){double r=0,a=.5;for(int i=0;i<10;i++){r+=noise(x,y)*a;double b=x*1.72+y*1.12;y=y*1.72-x*1.12;x=b;a*=.51;}return r;}
const int W=3200,H=1800;
unsigned char img[H][W][3];
int main(int argc,char**argv){
int n=argc>1?atoi(argv[1]):0;
RGB sky[]={{48,153,222},{150,92,245},{35,201,187},{232,102,57}};
RGB warm[]={{255,154,70},{255,91,134},{226,238,167},{255,211,150}};
RGB blue=sky[n],gold=warm[n],white={255,243,216};
#pragma omp parallel for
for(int j=0;j<H;j++)for(int i=0;i<W;i++){
double x=double(i)/H-1.225,y=double(j)/H-.375,r=.301-.026*n;
double u=.94*x-.342*y,v=.342*x+.94*y;
double d=hypot(u,v),h=d-r, a=fb(x*3+n,y*4),b=fb(4*u+a,9*v+a*2),c=fb(8*u+b,v*20+b*2);
double cloud=pow(max(0.,b*1.6+c*.53-.54),3)*exp(-abs(v+.14)*4);
RGB col=RGB{3,8,18}+blue*(.069+cloud*.64)+gold*(cloud*.63*max(0.,1-abs(u+.46)*2));
double star=rand2(i,j);
if(star>.998)col=col+white*(pow((star-.998)*500,6)*.8);
double sun=hypot(u+.228,v+.2);
col=col+gold*(.037/(sun+.01));
double light=clamp(.5-(u*.65+v*.75)/r*.5,0.,1.);
if(h>0) col=col+blue*(exp(-h*17)*.65*light)+white*(exp(-h*390)*1.6*light);
else{
double z=sqrt(r*r-d*d)/r;
double t=v/r-.14*z+.08*fb(u*7,v*24)+.013*fb(55*u,55*v);
double bands=fb(t*28,n*5+1)*.7+fb(t*200,u*8)*.26+fb(t*1000,u*39)*.12;
double lit=max(0.,(light-.53)*1.8-z*.66);
col=RGB{4,9,20}+blue*(.043+pow(1-z,3)*light*1.4)+(blue*(1.55-bands)+white*(bands*bands))*lit*(.35+bands)+white*(exp(h*240)*light*light);
}
double ring=hypot(u,v*(5+n));
if((h>0||v>0)&&ring>.38&&ring<.93){
double grain=fb(ring*105,1)+noise(ring*1487,2)*.49+rand2(i,j)*.25;
double power=(.3+.7*noise(ring*32,3))*grain*grain*(ring>.65?.44:1)*(ring>.538&&ring<.56?.08:1)*min(1.,(.93-ring)*9);
col=col*(1-min(.9,power))+(gold*(.92-u)+white*.39)*power;
}
col=col+gold*(.016/(sun+.002))+white*(.00068/(sun*sun+.0001));
double m=hypot(x-.365,y+.221);
if(m<.044)col=RGB{10,16,30}+blue*(pow(m/.044,12)*max(0.,(.365-x)*27));
int k=0;for(double f:{col.r,col.g,col.b})img[j][i][k++]=clamp(f+rand2(j,i)*5,0.,255.);
}
printf("P6\n%d %d\n255\n",W,H);fwrite(img,1,sizeof(img),stdout);}
